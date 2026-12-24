import { wait } from './wait'

export const addRequestDelay = async <T>(request: Promise<T>, delay = 500, signal?: AbortSignal) => {
  const [data] = await Promise.all([request, wait(delay, signal)])
  return data
}
