export type EscalationState = 'IDLE' | 'GENTLE' | 'FIRM' | 'ALARM' | 'WORRIED' | 'GUARDIAN_ALERT';
export type EscalationEvent = {
    id: string;
    type: string;
    triggerAt: number;
    expiresAt: number;
    maxAttempts: number;
    intervalMs: number;
    snoozes: number;
    maxSnoozes: number;
    attempt: number;
    state: EscalationState;
    acknowledgedAt?: number;
    conditionMetAt?: number;
    cancelledAt?: number;
    nextAt: number;
    lastReason?: string;
};
export type TransitionResult = {
    event: EscalationEvent;
    changed: boolean;
    reason: string;
};
export declare function createEvent(input: Pick<EscalationEvent, 'id' | 'type' | 'triggerAt' | 'expiresAt' | 'maxAttempts' | 'intervalMs'>, now?: number): EscalationEvent;
export declare function acknowledge(event: EscalationEvent, now?: number): TransitionResult;
export declare function satisfy(event: EscalationEvent, now?: number): TransitionResult;
export declare function cancel(event: EscalationEvent, now?: number): TransitionResult;
export declare function snooze(event: EscalationEvent, durationMs: number, now?: number): TransitionResult;
export declare function advance(event: EscalationEvent, now?: number, guardianEnabled?: boolean): TransitionResult;
export declare function stateForAttempt(attempt: number, maxAttempts: number, guardianEnabled?: boolean): EscalationState;
export declare function isStopped(event: EscalationEvent): boolean;
export declare function recoveryClasses(attended: number, held: number, target?: number): number;
export type Coordinates = {
    latitude: number;
    longitude: number;
    accuracy: number;
    timestamp?: number;
};
export type GeoResult = {
    inside: boolean | null;
    distanceM: number | null;
    confidence: 'confirmed' | 'uncertain' | 'unverified';
    reason: string;
};
export declare function haversineMeters(a: Pick<Coordinates, 'latitude' | 'longitude'>, b: Pick<Coordinates, 'latitude' | 'longitude'>): number;
export declare function evaluateGeofence(point: Coordinates, center: Pick<Coordinates, 'latitude' | 'longitude'>, radiusM: number): GeoResult;
export declare function impossibleSpeed(previous: Coordinates, current: Coordinates, maxKmh?: number): boolean;
declare const introductions: {
    readonly en: {
        readonly gentle: readonly ["A gentle nudge, kanna.", "Hey, beta.", "Love, quick reminder.", "Morning, my dear.", "One small step now."];
        readonly firm: readonly ["Kanna, it is time to move.", "Let’s get going now, beta.", "Time to follow your plan.", "Please take the next step now.", "You can do this; start now."];
        readonly alarm: readonly ["Kanna, this is time-sensitive.", "Beta, please act now.", "It is time to get moving.", "Your class is coming up now.", "Let’s not lose more time."];
        readonly worried: readonly ["Checking in, kanna.", "Beta, are you okay?", "I’m here if plans changed.", "Could you let me know how you are?", "Kanna, what would help right now?"];
    };
    readonly te: {
        readonly gentle: readonly ["చిన్న రిమైండర్ కన్నా.", "అమ్మ గుర్తు చేస్తోంది బంగారం.", "మెల్లగా మొదలుపెడదామా?", "ఒక్క చిన్న అడుగు వేయమ్మా.", "కన్నా, ఇది నీకోసం."];
        readonly firm: readonly ["కన్నా, ఇప్పుడు బయలుదేరే సమయం.", "బంగారం, ప్లాన్ ప్రకారం మొదలుపెట్టు.", "ఇప్పుడు ముందడుగు వేయమ్మా.", "క్లాస్ సమయం దగ్గరపడుతోంది.", "నువ్వు చేయగలవు, మొదలుపెట్టు."];
        readonly alarm: readonly ["కన్నా, ఇది ముఖ్యమైన సమయం.", "బంగారం, ఇప్పుడే చర్య తీసుకో.", "ఇప్పుడు కదలాల్సిన సమయం.", "క్లాస్ సమయం దగ్గరైంది కన్నా.", "ఇంకా ఆలస్యం చేయకూడదు."];
        readonly worried: readonly ["చెక్ చేస్తున్నాను కన్నా.", "బంగారం, బాగున్నావా?", "ప్లాన్ మారితే చెప్పమ్మా.", "ఇప్పుడు నీకు ఏం సహాయం కావాలి?", "కన్నా, నీ పరిస్థితి చెప్పగలవా?"];
    };
    readonly hi: {
        readonly gentle: readonly ["एक छोटा सा याद दिलाना, बेटा।", "अम्मा की एक प्यारी याद।", "धीरे से शुरू करें?", "एक छोटा कदम अभी।", "बेटा, यह तुम्हारे लिए।"];
        readonly firm: readonly ["बेटा, अब निकलने का समय है।", "अब अपनी योजना शुरू करो।", "अभी अगला कदम लो।", "क्लास का समय पास आ रहा है।", "तुम कर सकते हो, शुरू करो।"];
        readonly alarm: readonly ["बेटा, यह ज़रूरी समय है।", "कृपया अभी कदम उठाओ।", "अब आगे बढ़ने का समय है।", "क्लास का समय हो रहा है।", "अब और देर न करें।"];
        readonly worried: readonly ["बेटा, हाल पूछ रही हूँ।", "क्या तुम ठीक हो?", "योजना बदली हो तो बताना।", "अभी किस मदद की ज़रूरत है?", "तुम कैसी/कैसे हो, बता सकते हो?"];
    };
    readonly tenglish: {
        readonly gentle: readonly ["Small reminder kanna.", "Amma nunchi oka gentle nudge.", "Slow ga start cheddama?", "One chinna step ippude.", "Kanna, just for you."];
        readonly firm: readonly ["Kanna, ippudu move avvali.", "Plan prakaram start cheyyi beta.", "Next step ippude teesuko.", "Class time daggaravutondi.", "You can do it, start now."];
        readonly alarm: readonly ["Kanna, idi time-sensitive.", "Beta, ippude action teesuko.", "Ippudu bayalderalsina time.", "Class time ayyindi kanna.", "Inka delay cheyyakudadhu."];
        readonly worried: readonly ["Checking in kanna.", "Beta, baane unnava?", "Plan change ayite cheppu.", "Ippudu em help kavali?", "Kanna, how are things?"];
    };
};
export type FallbackLanguage = keyof typeof introductions;
export type FallbackTone = keyof typeof introductions.en;
export declare function fallbackMessages(language: FallbackLanguage, tone: FallbackTone): string[];
export {};
