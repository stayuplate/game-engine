export interface StateHandlers<TState extends string, TContext> {
  onEnter?: (ctx: TContext, prev: TState | null) => void;
  onUpdate?: (ctx: TContext, dt: number) => void;
  onExit?: (ctx: TContext, next: TState) => void;
}

/**
 * Lightweight typed finite state machine for AI behaviors, bosses,
 * game phases, and character controllers.
 */
export class StateMachine<TState extends string, TContext = undefined> {
  private _state: TState;
  private _timeInState = 0;

  constructor(
    initial: TState,
    private states: Partial<Record<TState, StateHandlers<TState, TContext>>>,
    private context: TContext
  ) {
    this._state = initial;
    this.states[initial]?.onEnter?.(this.context, null);
  }

  get state(): TState {
    return this._state;
  }

  /** Seconds elapsed since entering the current state. */
  get timeInState(): number {
    return this._timeInState;
  }

  is(state: TState): boolean {
    return this._state === state;
  }

  transition(next: TState, force = false): void {
    if (next === this._state && !force) return;
    const prev = this._state;
    this.states[prev]?.onExit?.(this.context, next);
    this._state = next;
    this._timeInState = 0;
    this.states[next]?.onEnter?.(this.context, prev);
  }

  update(dt: number): void {
    this._timeInState += dt;
    this.states[this._state]?.onUpdate?.(this.context, dt);
  }
}
