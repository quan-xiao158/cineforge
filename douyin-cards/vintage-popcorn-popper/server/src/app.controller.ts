import { Controller, Get } from '@nestjs/common';

/**
 * 健康检查控制器
 * 用于服务验活，不使用全局前缀
 */
@Controller('v1')
export class HealthController {
  /**
   * 平台通过该接口状态（是否返回 Status Code 200）判断服务存活性。
   */
  @Get('ping')
  ping(): string {
    return 'pong';
  }
}
