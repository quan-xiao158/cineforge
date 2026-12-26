"""Unit tests for Colab Web UI session adoption, post-503 rescue, and full server cleanup."""

from __future__ import annotations

import subprocess
from pathlib import Path
from unittest.mock import patch

from colab_cli.client import (
    Accelerator,
    AssignmentVariant,
    ListedAssignment,
    RuntimeProxyInfo,
    Shape,
)
from colab_cli.state import SessionState, StateStore

from h3studio import colab_bridge


def _make_assignment(
    *,
    endpoint: str,
    accelerator: Accelerator,
    shape: Shape = Shape.STANDARD,
    token: str = "proxy-tok-123",
    url: str = "https://example-colab-runtime.googleusercontent.com",
) -> ListedAssignment:
    return ListedAssignment(
        accelerator=accelerator,
        endpoint=endpoint,
        variant=AssignmentVariant.GPU,
        machineShape=shape,
        runtimeProxyInfo=RuntimeProxyInfo(
            token=token,
            tokenExpiresInSeconds=3600,
            url=url,
        ),
    )


def test_adopt_matching_browser_session_filters_gpu_and_shape(tmp_path: Path) -> None:
    store = StateStore(str(tmp_path / "sessions.json"))
    attempts = [("G4", False), ("H100", False), ("A100", True)]

    # Rejects L4 and Standard-RAM A100 when high_mem=True is required for A100
    unwanted = [
        _make_assignment(endpoint="gpu-l4-s-111", accelerator=Accelerator.L4, shape=Shape.STANDARD),
        _make_assignment(endpoint="gpu-a100-s-222", accelerator=Accelerator.A100, shape=Shape.STANDARD),
    ]
    assert (
        colab_bridge._adopt_matching_server_assignment(
            "h3-studio", attempts, assignments=unwanted, store=store
        )
        is None
    )
    assert store.get("h3-studio") is None

    # Adopts Web UI A100 High-RAM `[?]` assignment immediately
    web_a100_hm = _make_assignment(
        endpoint="gpu-a100-hm-euw4a0-web999",
        accelerator=Accelerator.A100,
        shape=Shape.HIGH_RAM,
        token="fresh-web-token",
    )
    adopted_gpu = colab_bridge._adopt_matching_server_assignment(
        "h3-studio", attempts, assignments=[*unwanted, web_a100_hm], store=store
    )
    assert adopted_gpu == "A100"
    saved = store.get("h3-studio")
    assert saved is not None
    assert saved.endpoint == "gpu-a100-hm-euw4a0-web999"
    assert saved.token == "fresh-web-token"
    assert saved.accelerator == "A100"
    assert saved.machine_shape == "HIGH_RAM"


def test_adopt_preserves_kernel_id_when_same_endpoint(tmp_path: Path) -> None:
    store = StateStore(str(tmp_path / "sessions.json"))
    store.add(
        SessionState(
            name="h3-studio",
            token="old-token",
            url="https://old.url",
            endpoint="gpu-g4-s-same",
            variant="GPU",
            accelerator="G4",
            machine_shape="STANDARD",
            kernel_id="kern-abc",
            session_id="sess-xyz",
        )
    )
    g4_live = _make_assignment(
        endpoint="gpu-g4-s-same",
        accelerator=Accelerator.G4,
        shape=Shape.STANDARD,
        token="refreshed-token",
        url="https://refreshed.url",
    )
    adopted_gpu = colab_bridge._adopt_matching_server_assignment(
        "h3-studio", [("G4", False)], assignments=[g4_live], store=store
    )
    assert adopted_gpu == "G4"
    saved = store.get("h3-studio")
    assert saved is not None
    assert saved.token == "refreshed-token"
    assert saved.kernel_id == "kern-abc"
    assert saved.session_id == "sess-xyz"


def test_ensure_session_adopts_web_session_without_calling_colab_new(tmp_path: Path) -> None:
    store = StateStore(str(tmp_path / "sessions.json"))
    web_h100 = _make_assignment(
        endpoint="gpu-h100-s-web777",
        accelerator=Accelerator.H100,
        shape=Shape.STANDARD,
    )

    with (
        patch.object(
            colab_bridge,
            "check_auth_nonblocking",
            return_value={"authenticated": True, "reason": "ok", "sessions_raw": ""},
        ),
        patch.object(colab_bridge, "_fetch_server_assignments", return_value=[web_h100]),
        patch("colab_cli.common.state._store", store),
        patch.object(colab_bridge, "_run_colab") as mock_run_colab,
    ):
        allocated = colab_bridge.ensure_session("h3-studio", gpu="G4", high_mem=True)

    assert allocated == "H100"
    mock_run_colab.assert_not_called()
    assert store.get("h3-studio") is not None
    assert store.get("h3-studio").endpoint == "gpu-h100-s-web777"


def test_ensure_session_rescues_orphan_after_http_503(tmp_path: Path) -> None:
    store = StateStore(str(tmp_path / "sessions.json"))
    orphan_g4 = _make_assignment(
        endpoint="gpu-g4-s-behind503",
        accelerator=Accelerator.G4,
        shape=Shape.STANDARD,
    )

    # First check before `colab new`: empty. Second check right after `colab new` 503: orphan G4 is live!
    fetch_calls = [[], [orphan_g4]]

    with (
        patch.object(
            colab_bridge,
            "check_auth_nonblocking",
            return_value={"authenticated": True, "reason": "ok", "sessions_raw": ""},
        ),
        patch.object(colab_bridge, "_active_public_api_quota_project", return_value=None),
        patch.object(
            colab_bridge,
            "_fetch_server_assignments",
            side_effect=lambda: fetch_calls.pop(0),
        ),
        patch("colab_cli.common.state._store", store),
        patch.object(
            colab_bridge,
            "_run_colab",
            return_value=subprocess.CompletedProcess(
                args=["colab", "new"],
                returncode=1,
                stdout="",
                stderr="[colab] Backend returned HTTP 503 while allocating G4.",
            ),
        ) as mock_run_colab,
    ):
        allocated = colab_bridge.ensure_session("h3-studio", gpu="G4", high_mem=True)

    assert allocated == "G4"
    assert mock_run_colab.call_count == 1
    assert store.get("h3-studio") is not None
    assert store.get("h3-studio").endpoint == "gpu-g4-s-behind503"


def test_stop_all_sessions_unassigns_untracked_web_endpoints() -> None:
    untracked_web = _make_assignment(
        endpoint="gpu-a100-hm-untracked",
        accelerator=Accelerator.A100,
        shape=Shape.HIGH_RAM,
    )
    calls: list[list[str]] = []

    def fake_run_colab(args: list[str], **kwargs):
        calls.append(args)
        return subprocess.CompletedProcess(
            args=args, returncode=0, stdout="[colab] OK", stderr=""
        )

    with (
        patch.object(
            colab_bridge,
            "check_auth_nonblocking",
            return_value={"authenticated": True, "reason": "ok", "sessions_raw": ""},
        ),
        patch.object(colab_bridge, "_active_public_api_quota_project", return_value=None),
        patch.object(colab_bridge, "_fetch_server_assignments", return_value=[untracked_web]),
        patch.object(colab_bridge, "_run_colab", side_effect=fake_run_colab),
    ):
        out = colab_bridge.stop_all_sessions()

    assert ["stop", "--all"] in calls
    assert ["stop", "-s", "gpu-a100-hm-untracked"] in calls
    assert "gpu-a100-hm-untracked" in out


def test_ensure_session_provisions_via_public_api_lro_without_cli(tmp_path: Path) -> None:
    store = StateStore(str(tmp_path / "sessions.json"))
    api_calls: list[tuple[str, str]] = []

    def fake_public_api_request(method, path, quota_project, **kwargs):
        api_calls.append((method, path))
        if method == "POST" and path == "/v1beta/runtimes":
            assert quota_project == "proj-test-123"
            assert kwargs["json_body"] == {
                "runtimeSpec": {
                    "variant": "VARIANT_GPU",
                    "accelerator": "G4",
                    "shape": "SHAPE_STANDARD",
                }
            }
            return 200, {"name": "operations/op-g4-1", "done": False}, ""
        if method == "GET" and path == "/v1/operations/op-g4-1:wait":
            return (
                200,
                {
                    "name": "operations/op-g4-1",
                    "done": True,
                    "response": {
                        "name": "runtimes/r-test-g4",
                        "runtimeSpec": {
                            "variant": "VARIANT_GPU",
                            "accelerator": "G4",
                            "shape": "SHAPE_STANDARD",
                        },
                        "connectionInfo": {
                            "endpoint": "gpu-g4-s-public-1",
                            "url": "https://8080-gpu-g4-s-public-1.prod.r.colab.dev",
                            "token": "pub-tok-abc",
                            "expireTime": "2099-01-01T00:00:00Z",
                        },
                    },
                },
                "",
            )
        raise AssertionError(f"Unexpected Public API call: {method} {path}")

    with (
        patch.object(
            colab_bridge,
            "check_auth_nonblocking",
            return_value={"authenticated": True, "reason": "ok", "sessions_raw": ""},
        ),
        patch.object(colab_bridge, "_active_public_api_quota_project", return_value="proj-test-123"),
        patch.object(colab_bridge, "_fetch_server_assignments", return_value=[]),
        patch.object(colab_bridge, "_public_api_request", side_effect=fake_public_api_request),
        patch("colab_cli.common.state._store", store),
        patch.object(colab_bridge, "_run_colab") as mock_run_colab,
    ):
        allocated = colab_bridge.ensure_session("h3-studio", gpu="G4", high_mem=True)

    assert allocated == "G4"
    mock_run_colab.assert_not_called()
    assert api_calls == [
        ("POST", "/v1beta/runtimes"),
        ("GET", "/v1/operations/op-g4-1:wait"),
    ]
    saved = store.get("h3-studio")
    assert saved is not None
    assert saved.endpoint == "gpu-g4-s-public-1"
    assert saved.token == "pub-tok-abc"
    assert colab_bridge._RUNTIME_NAME_BY_ENDPOINT.get("gpu-g4-s-public-1") == "runtimes/r-test-g4"


def test_stop_session_deletes_via_public_api(tmp_path: Path) -> None:
    store = StateStore(str(tmp_path / "sessions.json"))
    store.add(
        SessionState(
            name="h3-studio",
            token="pub-tok",
            url="https://example.colab.dev",
            endpoint="gpu-g4-s-pubdel",
            variant="GPU",
            accelerator="G4",
            machine_shape="STANDARD",
        )
    )
    colab_bridge._RUNTIME_NAME_BY_ENDPOINT["gpu-g4-s-pubdel"] = "runtimes/r-del-1"
    delete_calls: list[tuple[str, str, dict]] = []

    def fake_public_api_request(method, path, quota_project, **kwargs):
        delete_calls.append((method, path, kwargs.get("params") or {}))
        return 200, {}, ""

    with (
        patch.object(colab_bridge, "_active_public_api_quota_project", return_value="proj-test-123"),
        patch.object(colab_bridge, "_public_api_request", side_effect=fake_public_api_request),
        patch("colab_cli.common.state._store", store),
        patch.object(colab_bridge, "_run_colab") as mock_run_colab,
    ):
        colab_bridge.stop_session("h3-studio")

    mock_run_colab.assert_not_called()
    assert delete_calls == [("DELETE", "/v1beta/runtimes/r-del-1", {"allowMissing": "true"})]
    assert store.get("h3-studio") is None


def test_exec_python_file_reconnects_after_websocket_loss_and_resets_kernel(tmp_path: Path) -> None:
    store = StateStore(str(tmp_path / "sessions.json"))
    store.add(
        SessionState(
            name="h3-studio",
            token="expiring-tok",
            url="https://old-proxy.url",
            endpoint="gpu-g4-s-live",
            variant="GPU",
            accelerator="G4",
            machine_shape="STANDARD",
            kernel_id="wedged-kernel-1",
            session_id="wedged-sess-1",
        )
    )
    live_g4 = _make_assignment(
        endpoint="gpu-g4-s-live",
        accelerator=Accelerator.G4,
        shape=Shape.STANDARD,
        token="rotated-fresh-tok",
        url="https://fresh-proxy.url",
    )

    script = tmp_path / "render_shot_02.py"
    script.write_text("print('H3_RENDER_DONE=/content/h3_outputs/shot_02.mp4')\n", encoding="utf-8")

    exec_results = [
        subprocess.CompletedProcess(
            args=["colab", "exec"],
            returncode=1,
            stdout="[h3-render] Still rendering shot_02 (660s elapsed)...",
            stderr="RuntimeError: Connection was lost.",
        ),
        subprocess.CompletedProcess(
            args=["colab", "exec"],
            returncode=0,
            stdout="[h3-render] Resuming active shot_02 -> prompt_id=abc\nH3_RENDER_DONE=/content/h3_outputs/shot_02.mp4\n",
            stderr="",
        ),
    ]

    with (
        patch("colab_cli.common.state._store", store),
        patch.object(colab_bridge, "_fetch_server_assignments", return_value=[live_g4]),
        patch.object(colab_bridge, "_run_colab", side_effect=lambda *a, **kw: exec_results.pop(0)) as mock_run,
    ):
        res = colab_bridge.exec_python_file(
            "h3-studio",
            script,
            timeout=300,
            retry_delays=(0.01,),
        )

    assert res.returncode == 0
    assert "H3_RENDER_DONE=" in res.stdout
    assert mock_run.call_count == 2
    refreshed = store.get("h3-studio")
    assert refreshed is not None
    assert refreshed.token == "rotated-fresh-tok"
    assert refreshed.kernel_id is None
    assert refreshed.session_id is None


def test_exec_python_file_does_not_retry_fatal_comfy_error(tmp_path: Path) -> None:
    script = tmp_path / "render_shot_bad.py"
    script.write_text("pass\n", encoding="utf-8")

    with (
        patch.object(colab_bridge, "refresh_session_token", return_value=True),
        patch.object(
            colab_bridge,
            "_run_colab",
            return_value=subprocess.CompletedProcess(
                args=["colab", "exec"],
                returncode=2,
                stdout="",
                stderr="[h3-render] H3_FATAL_ERROR: Execution error: invalid prompt",
            ),
        ) as mock_run,
    ):
        try:
            colab_bridge.exec_python_file("h3-studio", script, timeout=300, retry_delays=(0.01,))
            assert False, "Expected ColabCommandError"
        except colab_bridge.ColabCommandError as exc:
            assert "H3_FATAL_ERROR" in str(exc)

    assert mock_run.call_count == 1


def test_generate_render_shot_script_is_idempotent_and_bounded() -> None:
    from h3studio.remote_payloads import generate_render_shot_script

    src = generate_render_shot_script(
        "shot_02",
        {"1": {"class_type": "SaveVideo", "inputs": {}}},
        attempt_id="att123",
        poll_window_sec=90,
    )
    compile(src, "<render_shot_02.py>", "exec")
    assert "ATTEMPT_ID = 'att123'" in src
    assert "POLL_WINDOW_SEC = 90" in src
    assert "H3_RENDER_RUNNING=" in src
    assert "H3_RENDER_DONE=" in src
    assert "_is_in_queue" in src


def test_check_auth_nonblocking_retries_transient_ssl_only() -> None:
    calls: list[list[str]] = []

    def fake_ssl_then_ok(args: list[str], **kwargs):
        calls.append(args)
        if len(calls) == 1:
            return subprocess.CompletedProcess(
                args=args,
                returncode=1,
                stdout="",
                stderr="SSLError: [SSL: UNEXPECTED_EOF_WHILE_READING] EOF occurred",
            )
        return subprocess.CompletedProcess(
            args=args,
            returncode=0,
            stdout="No active sessions found on server.\n",
            stderr="",
        )

    with (
        patch.object(colab_bridge, "has_cached_oauth_token", return_value=True),
        patch.object(colab_bridge, "_run_colab", side_effect=fake_ssl_then_ok),
        patch.object(colab_bridge.time, "sleep"),
    ):
        res = colab_bridge.check_auth_nonblocking()
    assert res["authenticated"] is True
    assert len(calls) == 2

    # Non-transient auth error does not retry
    auth_calls = 0

    def fake_auth_fail(args: list[str], **kwargs):
        nonlocal auth_calls
        auth_calls += 1
        return subprocess.CompletedProcess(
            args=args,
            returncode=1,
            stdout="",
            stderr="HTTP 401: invalid_grant / unauthorized",
        )

    with (
        patch.object(colab_bridge, "has_cached_oauth_token", return_value=True),
        patch.object(colab_bridge, "_run_colab", side_effect=fake_auth_fail),
        patch.object(colab_bridge.time, "sleep"),
    ):
        res2 = colab_bridge.check_auth_nonblocking()
    assert res2["authenticated"] is False
    assert auth_calls == 1


def test_fetch_server_assignments_prefers_tunnel_with_public_fallback() -> None:
    tunnel_g4 = _make_assignment(endpoint="gpu-g4-s-canonical", accelerator=Accelerator.G4, token="tok-tunnel")
    public_g4 = _make_assignment(endpoint="dLHL082publicId", accelerator=Accelerator.G4, token="tok-public")

    with (
        patch("colab_cli.common.state.client.list_assignments", return_value=[tunnel_g4]),
        patch.object(colab_bridge, "_active_public_api_quota_project", return_value="proj-1"),
        patch.object(colab_bridge, "_list_public_runtimes", return_value=[(public_g4, "runtimes/dLHL082publicId")]) as mock_pub,
    ):
        res = colab_bridge._fetch_server_assignments()
    assert [a.endpoint for a in res] == ["gpu-g4-s-canonical"]
    mock_pub.assert_not_called()

    with (
        patch("colab_cli.common.state.client.list_assignments", return_value=[]),
        patch.object(colab_bridge, "_active_public_api_quota_project", return_value="proj-1"),
        patch.object(colab_bridge, "_list_public_runtimes", return_value=[(public_g4, "runtimes/dLHL082publicId")]) as mock_pub2,
    ):
        res2 = colab_bridge._fetch_server_assignments()
    assert [a.endpoint for a in res2] == ["dLHL082publicId"]
    mock_pub2.assert_called_once_with("proj-1")


def test_upload_file_chunks_large_file_and_skips_when_remote_matches(tmp_path: Path) -> None:
    payload = b"A" * 1024 + b"B" * 1024 + b"C" * 452
    big_file = tmp_path / "model.safetensors"
    big_file.write_bytes(payload)

    with (
        patch.object(colab_bridge, "_LARGE_UPLOAD_CHUNK_BYTES", 1024),
        patch.object(
            colab_bridge,
            "exec_python_file",
            return_value=subprocess.CompletedProcess(
                args=[], returncode=0, stdout="UPLOAD_MATCH=1\n", stderr=""
            ),
        ) as mock_exec_hit,
        patch.object(colab_bridge, "_upload_single_file") as mock_single_hit,
    ):
        colab_bridge.upload_file("h3-studio", big_file, "/content/ComfyUI/models/loras/model.safetensors")

    mock_exec_hit.assert_called_once()
    mock_single_hit.assert_not_called()

    chunk_sizes: list[int] = []
    remote_parts: list[str] = []

    def fake_single(_session: str, local_part: Path, remote_part: str, **kwargs) -> None:
        chunk_sizes.append(local_part.stat().st_size)
        remote_parts.append(remote_part)

    exec_scripts: list[str] = []

    def fake_exec(_session: str, script_path: Path, **kwargs):
        exec_scripts.append(script_path.read_text(encoding="utf-8"))
        out = "UPLOAD_MATCH=0\n" if len(exec_scripts) == 1 else "UPLOAD_ASSEMBLED=1\n"
        return subprocess.CompletedProcess(args=[], returncode=0, stdout=out, stderr="")

    with (
        patch.object(colab_bridge, "_LARGE_UPLOAD_CHUNK_BYTES", 1024),
        patch.object(colab_bridge, "exec_python_file", side_effect=fake_exec),
        patch.object(colab_bridge, "_upload_single_file", side_effect=fake_single),
    ):
        colab_bridge.upload_file("h3-studio", big_file, "/content/ComfyUI/models/loras/model.safetensors")

    assert chunk_sizes == [1024, 1024, 452]
    assert [Path(p).name for p in remote_parts] == ["part_0000", "part_0001", "part_0002"]
    assert len(exec_scripts) == 2
    assert "UPLOAD_ASSEMBLED=1" in exec_scripts[1]
