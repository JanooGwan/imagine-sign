import type { Index, Locale, Mode, Trio } from '@inky/shared/types'

type Basic = Exclude<Mode, 'ai'>
type Works = Record<Basic, Trio>
export type Step = 'input' | 'result' | 'save' | 'illustrated'

export type State = {
  raw: string
  name: string | null
  locale: Locale
  mode: Mode
  step: Step
  revision: number
  indices: Record<Basic, Index>
  works?: Works
  status: 'idle' | 'invalid' | 'loading' | 'error' | 'ready'
}

type Action =
  | { type: 'edit'; raw: string }
  | { type: 'invalid' }
  | { type: 'start'; name: string }
  | { type: 'finish'; revision: number; works?: Works }
  | { type: 'locale'; locale: Locale }
  | { type: 'mode'; mode: Mode }
  | { type: 'step'; step: Step }
  | { type: 'move'; delta: 1 | -1 }

export function initialState(locale: Locale): State {
  return {
    raw: '', name: null, locale, mode: 'script', step: 'input',
    revision: 0, indices: { script: 0, design: 0 }, status: 'idle',
  }
}

export function reduce(state: State, action: Action): State {
  switch (action.type) {
    case 'edit':
      return {
        ...initialState(state.locale), raw: action.raw, mode: state.mode,
        revision: state.revision + 1,
      }
    case 'invalid':
      return { ...state, status: 'invalid' }
    case 'start':
      return { ...state, name: action.name, status: 'loading', step: 'result' }
    case 'finish':
      if (action.revision !== state.revision) return state
      return { ...state, works: action.works, status: action.works ? 'ready' : 'error' }
    case 'locale':
      return { ...state, locale: action.locale }
    case 'mode':
      return { ...state, mode: action.mode }
    case 'step':
      if (action.step !== 'input' && state.name === null) return { ...state, step: 'input' }
      if (action.step === 'illustrated' && (!state.works || state.mode === 'ai')) return { ...state, step: 'result' }
      if (action.step === 'save' && (!state.works && state.mode !== 'ai')) return { ...state, step: 'result' }
      return { ...state, step: action.step }
    case 'move': {
      const { mode, indices } = state
      if (mode === 'ai' || !state.works) return state
      const index = (indices[mode] + action.delta + 3) % 3 as Index
      return { ...state, indices: { ...indices, [mode]: index } }
    }
  }
}
