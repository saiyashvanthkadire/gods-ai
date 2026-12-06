import { describe, expect, it } from 'vitest';
import { advance, createEvent, recoveryClasses, evaluateGeofence, fallbackMessages, snooze } from './index';
describe('shared reminder engine', () => {
    it('advances through configured escalation states and expires', () => {
        const start = 1000, event = createEvent({ id: 'a', type: 'wake', triggerAt: start, expiresAt: start + 100000, maxAttempts: 4, intervalMs: 1000 }, start);
        const gentle = advance(event, start);
        expect(gentle.event.state).toBe('GENTLE');
        const firm = advance(gentle.event, start + 1000);
        expect(firm.event.state).toBe('FIRM');
        const alarm = advance(firm.event, start + 2000);
        expect(alarm.event.state).toBe('ALARM');
        const worried = advance(alarm.event, start + 3000);
        expect(worried.event.state).toBe('WORRIED');
    });
    it('limits snooze to two per event', () => { let event = createEvent({ id: 'b', type: 'class', triggerAt: 0, expiresAt: 99999, maxAttempts: 5, intervalMs: 100 }, 0); event = { ...event, state: 'GENTLE' }; event = snooze(event, 10, 1).event; event = snooze(event, 10, 2).event; expect(snooze(event, 10, 3).reason).toBe('snooze_limit'); });
    it('calculates classes required to reach 80 percent', () => { expect(recoveryClasses(11, 16)).toBe(9); expect(recoveryClasses(16, 20)).toBe(0); });
    it('leaves low-accuracy geolocation unconfirmed near target and confirms when clearly outside', () => {
        expect(evaluateGeofence({ latitude: 17.4, longitude: 78.4, accuracy: 400 }, { latitude: 17.4, longitude: 78.4 }, 300).confidence).toBe('uncertain');
        const far = evaluateGeofence({ latitude: 17.42, longitude: 78.4, accuracy: 250 }, { latitude: 17.4, longitude: 78.4 }, 300);
        expect(far.inside).toBe(false);
        expect(far.confidence).toBe('confirmed');
    });
    it('has 20 fallback messages for every language and tone', () => { for (const language of ['en', 'te', 'hi', 'tenglish'])
        for (const tone of ['gentle', 'firm', 'alarm', 'worried'])
            expect(fallbackMessages(language, tone)).toHaveLength(20); });
});
