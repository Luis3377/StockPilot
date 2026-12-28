import { expect, it } from 'vitest';
import { Transcript } from './transcript';

it('joins simultaneous speakers, preserves repetitions, orders late fragments and ignores replay by event ID', () => {
  const log = new Transcript();
  log.append('user',{delta:'I bought',start_ms:100,end_ms:500});
  log.append('assistant',{delta:'Sure.',start_ms:450,end_ms:700});
  log.append('user',{delta:' blue lamps',start_ms:710,end_ms:900});
  log.append('user',{delta:' two',start_ms:510,end_ms:700});
  log.append('assistant',{delta:' Two',start_ms:910,end_ms:1000,event_id:'a'});
  log.append('assistant',{delta:' Two',start_ms:910,end_ms:1000,event_id:'a'});
  log.append('assistant',{delta:' two',start_ms:1000,end_ms:1100,event_id:'b'});
  log.finish();
  log.append('user',{delta:'Actually',start_ms:1600,end_ms:2000});
  expect(log.append('assistant',{delta:'!',start_ms:1100,end_ms:1150})?.historical).toBe(true);
  expect(log.turns).toMatchObject([
    {text:'I bought two blue lamps',reply:'Sure. Two two!',complete:true},
    {text:'Actually',reply:''}
  ]);
});

it('keeps incomplete and interrupted turns out of the completed pairs', () => {
  const log = new Transcript();
  log.append('user',{delta:'Sales?'});
  log.append('assistant',{delta:'The highest'});
  log.finish(true);
  log.append('assistant',{delta:' ignored'});
  log.finish();
  log.append('user',{delta:'Only today'});
  log.append('assistant',{delta:'Your sales'});
  expect(log.turns).toMatchObject([{text:'Sales?',reply:'The highest',interrupted:true},{text:'Only today',reply:'Your sales'}]);
  expect(log.turns.some(t=>t.complete)).toBe(false);
});

it('groups timed follow-ups without requiring a delegated response or done event', () => {
  const log = new Transcript();
  log.append('assistant',{delta:'Welcome',start_ms:200,end_ms:700});
  log.append('user',{delta:'Hello',start_ms:900,end_ms:1000});
  log.append('assistant',{delta:'Hello!',start_ms:1100,end_ms:1700});
  log.append('user',{delta:'Stock?',start_ms:1800,end_ms:2000});
  expect(log.turns.map(t => t.text)).toEqual(['','Hello','Stock?']);
});

it('a manual interrupt before the first caption suppresses the late output until the user speaks', () => {
  const log = new Transcript();
  log.finish(true);
  log.append('assistant',{delta:'Late'});
  expect(log.turns).toEqual([]);
  log.append('user',{delta:'Next'});
  log.append('assistant',{delta:'Reply'});
  expect(log.turns).toEqual([{text:'Next',reply:'Reply'}]);
  log.finish();
  log.append('user',{delta:'Show me everything'});
  log.finish(true);
  log.append('assistant',{delta:'Too late'});
  log.append('user',{delta:'Just the shoes'});
  expect(log.turns.slice(-2)).toMatchObject([
    {text:'Show me everything',reply:'',interrupted:true},
    {text:'Just the shoes',reply:''}
  ]);
});
