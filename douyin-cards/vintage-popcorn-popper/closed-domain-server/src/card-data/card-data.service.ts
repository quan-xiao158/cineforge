import { HttpException, Injectable } from '@nestjs/common';
import type { CardData, NoServerCardData } from './card-data.types';

@Injectable()
export class CardDataService {
  /**
   * 组装 CardData payload。该接口必须保持轻量且耗时可界定。
   * 较重或需要同步等待的逻辑应移到异步任务或独立接口，避免超时影响 Feed 分发。
   * 默认入口无业务依赖，返回 __noServer；保留模块与接口不代表存在业务服务。
   * 接入业务后返回值须符合 opencard/card-data/types.ts，并将对应域 Empty 显式改为 false。
   * 接入数据库后返回真实查询结果，初始化未完成/失败时透传异常，不回退为默认卡片。
   */
  async buildCardData(_openId?: string, _delegateToken?: string): Promise<CardData | NoServerCardData> {
    return { __noServer: true };
  }

  async buildDyCardResponse(openId?: string, delegateToken?: string): Promise<{ success: boolean; data: string }> {
    try {
      const payload = await this.buildCardData(openId, delegateToken);
      return {
        success: true,
        data: JSON.stringify(payload),
      };
    } catch (error: unknown) {
      // Preserve retryable initialization failures through every response wrapper.
      // This shared fragment also runs in the closed domain: do not import an open-domain guard here.
      if (error instanceof HttpException && error.getStatus() === 503) throw error;
      const message = error instanceof Error ? error.message : '获取卡片数据失败';
      console.error('[CardData] build failed:', error);
      return {
        success: false,
        data: JSON.stringify({ error: message }),
      };
    }
  }
}
