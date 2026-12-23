// Pure rules for Stroke Race. No DOM and no network code here.

export const MIN_STROKES = 10;
export const MAX_STROKES = 40;
export const MAX_POINTS = 24;
export const MIN_WIDTH = 1;
export const MAX_WIDTH = 12;
export const MAX_WHY_WORDS = 6;
export const CHECKPOINTS = Object.freeze([2, 4, 6, 9, 13, 18, 24, 30]);
export const COST_NOTE = "Runs on your own balance; quest credit works.";

/** A model reply that does not fit the expected form. */
export class ModelReplyError extends Error {
    constructor(message) {
        super(message);
        this.name = "ModelReplyError";
    }
}

const NUMBER_TEXT = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
const COLOR_TEXT = /^#[0-9a-fA-F]{6}$/;

function toNumber(value) {
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    if (typeof value === "string") {
        const text = value.trim();
        if (!NUMBER_TEXT.test(text)) return null;
        const number = Number(text);
        return Number.isFinite(number) ? number : null;
    }
    return null;
}

function clamp(value, low, high) {
    return Math.min(high, Math.max(low, value));
}

function cleanWhy(value) {
    if (typeof value !== "string") return "";
    return value.trim().split(/\s+/).filter(Boolean).slice(0, MAX_WHY_WORDS).join(" ");
}

function cleanStroke(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    if (typeof raw.color !== "string" || !COLOR_TEXT.test(raw.color.trim())) return null;
    const width = toNumber(raw.width);
    if (width === null) return null;
    if (!Array.isArray(raw.points)) return null;

    const points = [];
    for (const point of raw.points) {
        if (points.length >= MAX_POINTS) break;
        if (!Array.isArray(point) || point.length < 2) continue;
        const x = toNumber(point[0]);
        const y = toNumber(point[1]);
        if (x === null || y === null) continue;
        points.push([clamp(x, 0, 100), clamp(y, 0, 100)]);
    }
    if (points.length < 2) return null;

    return {
        color: raw.color.trim().toLowerCase(),
        width: clamp(width, MIN_WIDTH, MAX_WIDTH),
        points,
        why: cleanWhy(raw.why),
    };
}

/**
 * Clean a list of raw strokes.
 * Bad strokes are dropped, values are clipped, and the list is capped.
 */
export function cleanStrokes(raw) {
    if (!Array.isArray(raw)) return [];
    const strokes = [];
    for (const item of raw) {
        if (strokes.length >= MAX_STROKES) break;
        const stroke = cleanStroke(item);
        if (stroke) strokes.push(stroke);
    }
    return strokes;
}

/** Check the painter reply shape, then clean its strokes. */
export function parsePainting(reply) {
    if (!reply || typeof reply !== "object" || Array.isArray(reply) || !Array.isArray(reply.strokes)) {
        throw new ModelReplyError("The painter did not send a strokes list.");
    }
    return cleanStrokes(reply.strokes);
}

function wordsOf(text) {
    return String(text)
        .normalize("NFKD")
        .replace(/\p{M}+/gu, "")
        .toLowerCase()
        .replace(/&/g, " and ")
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim()
        .split(/\s+/)
        .filter((word) => word && word !== "a" && word !== "an" && word !== "the");
}

function singular(word) {
    if (word.length <= 2 || /^\d+$/.test(word)) return word;
    if (word.endsWith("ies") && word.length > 3) return `${word.slice(0, -3)}y`;
    if (/(?:ses|xes|zes|ches|shes)$/.test(word)) return word.slice(0, -2);
    if (word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
    return word;
}

function sameWord(a, b) {
    return a === b || singular(a) === b || a === singular(b) || singular(a) === singular(b);
}

/** Words with articles, in/inside, and on/on top of folded together. */
function matchWords(text) {
    const raw = wordsOf(text);
    const words = [];
    for (let i = 0; i < raw.length; i++) {
        const word = raw[i];
        if (word === "inside") {
            words.push("in");
            continue;
        }
        if (word === "on" && raw[i + 1] === "top" && raw[i + 2] === "of") {
            words.push("on");
            i += 2;
            continue;
        }
        words.push(word);
    }
    return words;
}

function matches(text, target) {
    const guessWords = matchWords(text);
    const targetWords = matchWords(target);
    if (guessWords.length === 0 || guessWords.length !== targetWords.length) return false;
    return guessWords.every((word, index) => sameWord(word, targetWords[index]));
}

/** True when a guess matches the subject or one of its allowed words. */
export function isCorrect(guess, subject) {
    if (typeof guess !== "string") return false;
    const targets = typeof subject === "string"
        ? [subject]
        : [subject?.word, ...(Array.isArray(subject?.allowed) ? subject.allowed : [])];
    return targets.some((target) => typeof target === "string" && matches(guess, target));
}

/** Check and clean one guesser reply. Throws ModelReplyError on bad form. */
export function parseGuess(reply) {
    if (!reply || typeof reply !== "object" || Array.isArray(reply)) {
        throw new ModelReplyError("The guesser did not send an answer.");
    }
    const guess = typeof reply.guess === "string" ? reply.guess.replace(/\s+/g, " ").trim() : "";
    if (!guess) throw new ModelReplyError("The guesser did not send a word.");
    const sure = toNumber(reply.sure);
    if (sure === null) throw new ModelReplyError("The guesser did not send a sure score from 0 to 100.");
    return { guess: guess.slice(0, 80), sure: clamp(sure, 0, 100) };
}

/** Parse a guesser reply and judge it against the subject. */
export function judgeGuess(reply, subject) {
    const answer = parseGuess(reply);
    return { ...answer, correct: isCorrect(answer.guess, subject) };
}

function usableResult(result) {
    if (!result || typeof result !== "object") return null;
    const stroke = Number(result.stroke);
    if (!Number.isFinite(stroke)) return null;
    const sure = Number(result.sure);
    return { stroke, sure: Number.isFinite(sure) ? sure : 0 };
}

/**
 * Decide the winner from the first correct guess of each side.
 * Each side is null or an object with stroke and sure.
 */
export function decideWinner(left, right) {
    const a = usableResult(left);
    const b = usableResult(right);
    if (!a && !b) return { winner: "nobody", reason: "none" };
    if (a && !b) return { winner: "left", reason: "only-one" };
    if (!a && b) return { winner: "right", reason: "only-one" };
    if (a.stroke !== b.stroke) {
        return { winner: a.stroke < b.stroke ? "left" : "right", reason: "earlier" };
    }
    if (a.sure !== b.sure) {
        return { winner: a.sure > b.sure ? "left" : "right", reason: "surer" };
    }
    return { winner: "draw", reason: "tie" };
}

/** First correct guess in a list, or null. */
export function firstCorrect(guesses) {
    if (!Array.isArray(guesses)) return null;
    return guesses.find((guess) => guess && guess.correct === true) ?? null;
}

/**
 * Checkpoint strokes for one drawing: listed checkpoints below the stroke
 * count, then the last stroke. Never longer than the stroke count.
 */
export function checkpointsFor(strokeCount, checkpoints = CHECKPOINTS) {
    const total = Math.floor(Number(strokeCount));
    if (!Number.isFinite(total) || total < 1) return [];
    const marks = new Set();
    for (const mark of checkpoints) {
        const number = Number(mark);
        if (Number.isInteger(number) && number > 0 && number < total) marks.add(number);
    }
    marks.add(total);
    return [...marks].sort((a, b) => a - b);
}

/** Checkpoints for a race: based on the longer drawing. */
export function raceCheckpoints(leftCount, rightCount, checkpoints = CHECKPOINTS) {
    const left = Number.isFinite(Number(leftCount)) ? Number(leftCount) : 0;
    const right = Number.isFinite(Number(rightCount)) ? Number(rightCount) : 0;
    return checkpointsFor(Math.max(left, right), checkpoints);
}

/** Pick one item with a random function that returns 0 up to 1. */
export function pickRandom(items, rand = Math.random) {
    if (!Array.isArray(items) || items.length === 0) return null;
    const value = typeof rand === "function" ? Number(rand()) : 0;
    const safe = Number.isFinite(value) ? clamp(value, 0, 0.999999) : 0;
    return items[Math.floor(safe * items.length)];
}
