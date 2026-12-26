import '@tarojs/taro'

declare global {
  namespace Taro {
    interface AppConfig {
      /** 主应用首屏优先使用的静态资源完整 URL。 */
      preloadDataList?: string[]
    }
  }
}
