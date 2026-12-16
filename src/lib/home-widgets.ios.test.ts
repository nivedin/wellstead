/// <reference types="node" />
import assert from 'node:assert/strict';
import { before, beforeEach, describe, it, mock } from 'node:test';

import { startOfDay, startOfWeek } from './days';
import type { WidgetData } from './widget-data';

// The Keychain, the app's files and the widgets, which only exist on a phone.
const keychain = new Map<string, string>();
const files = new Map<string, string>();
const written: Record<string, { date: Date; props: Record<string, unknown> }[]> = {};
let made = 0;

mock.module('expo-secure-store', {
  exports: {
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 3,
    getItem: (key: string) => keychain.get(key) ?? null,
    setItem: (key: string, value: string) => void keychain.set(key, value),
  },
});
mock.module('expo-crypto', { exports: { randomUUID: () => `key-${++made}` } });
mock.module('expo-file-system', {
  exports: {
    Paths: { document: 'docs' },
    File: class {
      name: string;
      constructor(dir: string, name: string) {
        this.name = `${dir}/${name}`;
      }
      get exists() {
        return files.has(this.name);
      }
      create() {}
      write(text: string) {
        files.set(this.name, text);
      }
      textSync() {
        return files.get(this.name)!;
      }
      delete() {
        files.delete(this.name);
      }
    },
  },
});
const widget = (name: string) => ({
  updateTimeline: (entries: { date: Date; props: Record<string, unknown> }[]) => void (written[name] = entries),
});
mock.module(require.resolve('../widgets/up-next'), { exports: { upNext: widget('UpNext') } });
mock.module(require.resolve('../widgets/this-week'), { exports: { thisWeek: widget('ThisWeek') } });

let widgets: typeof import('./home-widgets.ios');
before(async () => {
  widgets = await import('./home-widgets.ios');
});

const today = startOfDay(Date.now());
const data = (over: Partial<WidgetData['upNext']> = {}, steps?: number[] | null): WidgetData => ({
  day: today,
  upNext: {
    label: '',
    name: 'Push Day',
    exercises: null,
    reason: null,
    action: 'Start',
    url: 'dailygoals://start?template=t',
    ...over,
  },
  week: {
    start: startOfWeek(today),
    days: Array(7).fill(false),
    count: 0,
    planned: 0,
    stepGoal: 0,
    ...(steps !== undefined && { steps }),
  },
  colors: { fill: '#000000', base: '#000000', left: '#000000', right: '#000000', low: '#000000' },
});

describe('iPhone widgets', () => {
  beforeEach(() => files.clear());

  it('makes the start key once and keeps it', () => {
    const key = widgets.widgetStartKey();
    assert.equal(key, 'key-1');
    assert.equal(keychain.get('widget-start-key'), key);
    assert.equal(widgets.widgetStartKey(), key);
    assert.equal(made, 1);
  });

  it('gives the key only to the link that starts a workout', () => {
    widgets.updateHomeWidgets(data());
    assert.equal(written.UpNext.length, 15);
    assert.equal(written.UpNext[0].props.url, `dailygoals://start?template=t&key=${widgets.widgetStartKey()}`);
    widgets.updateHomeWidgets(data({ action: 'Resume', url: 'dailygoals://workout' }));
    assert.equal(written.UpNext[0].props.url, 'dailygoals://workout');
    assert.equal(written.ThisWeek.length, 15);
  });

  it('keeps the last steps until they are read again, and drops them when turned off', () => {
    widgets.updateHomeWidgets(data({}, [5, 5, 5, 5, 5, 5, 5]));
    assert.equal(typeof written.ThisWeek[0].props.steps, 'string');
    widgets.updateHomeWidgets(data());
    assert.equal(typeof written.ThisWeek[0].props.steps, 'string');
    widgets.updateHomeWidgets(data({}, null));
    assert.equal('steps' in written.ThisWeek[0].props, false);
    assert.equal(files.size, 0);
  });
});
