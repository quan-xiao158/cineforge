import { localCardData } from '../../card-data/local-data'

export async function loadCardPayload(_taro: openCardTaro, _allowNetwork = true) {
  return localCardData
}
