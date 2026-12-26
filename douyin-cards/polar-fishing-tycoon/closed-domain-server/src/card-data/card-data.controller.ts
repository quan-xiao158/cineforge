import { All, Controller, Headers, HttpCode } from '@nestjs/common';
import { CardDataService } from './card-data.service';

/**
 * 平台 Feed 卡 / OpenCard 唯一渲染读接口。
 * 返回体 data 为 JSON.stringify(CardData)，须符合 opencard/card-data/types.ts；
 * 默认无业务实现返回 JSON.stringify({ __noServer: true })，接口保持注册。
 * 这是 Feed 分发关键路径，只允许轻量、有界读取；重操作必须移到异步任务或独立接口。
 */
@Controller('api')
export class CardDataController {
  constructor(private readonly cardDataService: CardDataService) {}

  @All('dy_card/data')
  @HttpCode(200)
  getDyCardData(
    @Headers('x-tt-openid') openId?: string,
    @Headers('x-dy-delegatetoken') delegateToken?: string,
  ): Promise<{ success: boolean; data: string }> {
    return this.cardDataService.buildDyCardResponse(openId, delegateToken);
  }
}
