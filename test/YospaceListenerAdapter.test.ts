import { describe, expect, it, vi } from 'vitest';
import type { AdBreak, Advert } from '@yospace/admanagement-sdk';
import { BYSListenerEvent, YospaceAdListenerAdapter } from '../src/ts/YospaceListenerAdapter';

describe('YospaceAdListenerAdapter', () => {
  it('translates SDK callbacks into listener events', () => {
    const adapter = new YospaceAdListenerAdapter();
    const received: unknown[] = [];
    Object.values(BYSListenerEvent).forEach((type) => adapter.addListener(type, (event) => received.push(event)));

    const adBreak = {} as AdBreak;
    const advert = {} as Advert;
    adapter.onAdvertBreakStart(adBreak);
    adapter.onAdvertStart(advert);
    adapter.onTrackingEvent('midpoint');
    adapter.onAdvertEnd();
    adapter.onAdvertBreakEnd();
    adapter.onAnalyticUpdate();

    expect(received).toEqual([
      { type: BYSListenerEvent.AD_BREAK_START, adBreak },
      { type: BYSListenerEvent.ADVERT_START, ad: advert },
      { type: BYSListenerEvent.ANALYTICS_FIRED, call_id: 'midpoint' },
      { type: BYSListenerEvent.ADVERT_END },
      { type: BYSListenerEvent.AD_BREAK_END },
      { type: BYSListenerEvent.ANALYTIC_UPDATED },
    ]);
  });

  it('passes a null ad break through', () => {
    const adapter = new YospaceAdListenerAdapter();
    const listener = vi.fn();
    adapter.addListener(BYSListenerEvent.AD_BREAK_START, listener);

    adapter.onAdvertBreakStart(null);

    expect(listener).toHaveBeenCalledWith({ type: BYSListenerEvent.AD_BREAK_START, adBreak: null });
  });

  it('calls all listeners of an event in order', () => {
    const adapter = new YospaceAdListenerAdapter();
    const calls: string[] = [];
    adapter.addListener(BYSListenerEvent.ADVERT_END, () => calls.push('first'));
    adapter.addListener(BYSListenerEvent.ADVERT_END, () => calls.push('second'));

    adapter.onAdvertEnd();

    expect(calls).toEqual(['first', 'second']);
  });

  it('stops calling removed listeners', () => {
    const adapter = new YospaceAdListenerAdapter();
    const removed = vi.fn();
    const kept = vi.fn();
    adapter.addListener(BYSListenerEvent.ADVERT_END, removed);
    adapter.addListener(BYSListenerEvent.ADVERT_END, kept);

    adapter.removeListener(BYSListenerEvent.ADVERT_END, removed);
    adapter.onAdvertEnd();

    expect(removed).not.toHaveBeenCalled();
    expect(kept).toHaveBeenCalledTimes(1);
  });

  it('ignores events without listeners', () => {
    const adapter = new YospaceAdListenerAdapter();

    expect(() => adapter.onAdvertEnd()).not.toThrow();
  });

  it('does not throw for unimplemented SDK callbacks', () => {
    const adapter = new YospaceAdListenerAdapter();

    expect(() => {
      adapter.onAdvertBreakEarlyReturn();
      adapter.onSessionError(0 as never);
      adapter.onTrackingError({ getErrorCode: () => 1 } as never);
    }).not.toThrow();
  });
});
