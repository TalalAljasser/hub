import { aiJson, clip, imageForAi } from '../../lib/ai'
import { cleanEstimate, type MealEstimate } from './food'

/** Claude's estimate from a photo of a meal (the 'meal' feature on the server). Throws an Error with a message fit to show. */
export async function estimateMeal(photo: Blob, hint: string): Promise<MealEstimate> {
  const image = await imageForAi(photo, 1280)
  const res = await aiJson<MealEstimate>({ feature: 'meal', data: { hint: clip(hint.trim(), 300) }, images: [image] })
  return cleanEstimate(res)
}
