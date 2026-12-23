import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
    CHECKPOINTS,
    COST_NOTE,
    MAX_POINTS,
    MAX_STROKES,
    MAX_WHY_WORDS,
    MIN_STROKES,
    ModelReplyError,
    cleanStrokes,
    checkpointsFor,
    decideWinner,
    firstCorrect,
    isCorrect,
    judgeGuess,
    parseGuess,
    parsePainting,
    pickRandom,
    raceCheckpoints,
} from "../js/engine.js";
import { SUBJECTS, customSubject, randomSubject } from "../js/subjects.js";
import { DEMO_ROUND } from "../js/demo.js";

test("constants match the task card", () => {
    assert.deepEqual([...CHECKPOINTS], [2, 4, 6, 9, 13, 18, 24, 30]);
    assert.equal(COST_NOTE, "Runs on your own balance; quest credit works.");
    assert.equal(MIN_STROKES, 10);
    assert.equal(MAX_STROKES, 40);
    assert.equal(MAX_POINTS, 24);
    assert.equal(MAX_WHY_WORDS, 6);
});

test("cleanStrokes keeps good strokes and clips values", () => {
    const raw = [{
        color: " #AA00FF ",
        width: 3,
        points: [[-20, 150], ["25.5", " 40 "], [50, 50]],
        why: "  a   very long note with far too many words  ",
    }];
    const strokes = cleanStrokes(raw);
    assert.equal(strokes.length, 1);
    assert.deepEqual(strokes[0], {
        color: "#aa00ff",
        width: 3,
        points: [[0, 100], [25.5, 40], [50, 50]],
        why: "a very long note with far too many words".split(" ").slice(0, 6).join(" "),
    });
});

test("cleanStrokes clips width to 1..12 and drops bad width", () => {
    const base = { color: "#112233", points: [[10, 10], [20, 20]], why: "line" };
    assert.equal(cleanStrokes([{ ...base, width: 0 }])[0].width, 1);
    assert.equal(cleanStrokes([{ ...base, width: -8 }])[0].width, 1);
    assert.equal(cleanStrokes([{ ...base, width: 99 }])[0].width, 12);
    assert.equal(cleanStrokes([{ ...base, width: "4" }])[0].width, 4);
    assert.equal(cleanStrokes([{ ...base, width: "wide" }]).length, 0);
    assert.equal(cleanStrokes([{ ...base }]).length, 0);
});

test("cleanStrokes drops odd colors, empty points, and bad point entries", () => {
    const color = "#112233";
    const cases = [
        { color: "red", width: 2, points: [[1, 1], [2, 2]] },
        { color: "#fff", width: 2, points: [[1, 1], [2, 2]] },
        { color: "#12345g", width: 2, points: [[1, 1], [2, 2]] },
        { color: "#112233", width: 2, points: [] },
        { color: "#112233", width: 2, points: [[10, 10]] },
        { color: "#112233", width: 2, points: "10,10 20,20" },
        { color: "#112233", width: 2, points: [["x", 10], [20, "y"]] },
        { color: "#112233", width: 2, points: [[true, 10], [20, 20]] },
        null,
        "stroke",
        [],
    ];
    assert.deepEqual(cleanStrokes(cases), []);
    assert.deepEqual(cleanStrokes("not a list"), []);
});

test("cleanStrokes skips empty points but keeps usable ones", () => {
    const strokes = cleanStrokes([{
        color: "#000000",
        width: 2,
        points: [[], [10, 10], [null, 5], [30, 30]],
        why: 123,
    }]);
    assert.equal(strokes.length, 1);
    assert.deepEqual(strokes[0].points, [[10, 10], [30, 30]]);
    assert.equal(strokes[0].why, "");
});

test("cleanStrokes caps points at 24 and strokes at 40", () => {
    const manyPoints = Array.from({ length: 30 }, (_, index) => [index, index]);
    const one = cleanStrokes([{ color: "#000000", width: 2, points: manyPoints }]);
    assert.equal(one[0].points.length, 24);

    const manyStrokes = Array.from({ length: 55 }, () => ({
        color: "#000000",
        width: 2,
        points: [[1, 1], [2, 2]],
    }));
    assert.equal(cleanStrokes(manyStrokes).length, 40);

    const mixed = manyStrokes.slice(0, 50);
    mixed.splice(0, 0, { color: "bad", width: 2, points: [[1, 1], [2, 2]] });
    assert.equal(cleanStrokes(mixed).length, 40);
});

test("parsePainting checks the reply shape", () => {
    for (const reply of [null, undefined, "x", [], {}, { strokes: "no" }, { strokes: {} }]) {
        assert.throws(() => parsePainting(reply), ModelReplyError);
    }
    assert.deepEqual(parsePainting({ strokes: [{ color: "nope" }] }), []);
    assert.equal(parsePainting({ strokes: [{ color: "#000000", width: 2, points: [[1, 1], [2, 2]] }] }).length, 1);
});

test("isCorrect handles case, spacing, punctuation, and articles", () => {
    assert.equal(isCorrect("cat", "cat"), true);
    assert.equal(isCorrect("  CAT! ", "cat"), true);
    assert.equal(isCorrect("the cat", "cat"), true);
    assert.equal(isCorrect("a cat", "cat"), true);
    assert.equal(isCorrect("an apple", "apple"), true);
    assert.equal(isCorrect("cat!", "cat"), true);
    assert.equal(isCorrect("cat", { word: "cat", allowed: [] }), true);
    assert.equal(isCorrect("the", "the"), false);
    assert.equal(isCorrect("", "cat"), false);
    assert.equal(isCorrect("   ", "cat"), false);
    assert.equal(isCorrect(42, "cat"), false);
});

test("isCorrect handles regular and tricky plurals", () => {
    assert.equal(isCorrect("cats", "cat"), true);
    assert.equal(isCorrect("cat", "cats"), true);
    assert.equal(isCorrect("the cats", "cat"), true);
    assert.equal(isCorrect("boxes", "box"), true);
    assert.equal(isCorrect("glasses", "glass"), true);
    assert.equal(isCorrect("glass", "glasses"), true);
    assert.equal(isCorrect("buses", "bus"), true);
    assert.equal(isCorrect("bus", "buses"), true);
    assert.equal(isCorrect("dishes", "dish"), true);
    assert.equal(isCorrect("berries", "berry"), true);
    assert.equal(isCorrect("ice creams", "ice cream"), true);
    assert.equal(isCorrect("cats", "dog"), false);
    assert.equal(isCorrect("cat dog", "cat"), false);
});

test("isCorrect uses allowed words only from the subject", () => {
    const cat = { word: "cat", allowed: ["kitten", "kitty", "feline"] };
    assert.equal(isCorrect("kitten", cat), true);
    assert.equal(isCorrect("Kittens!", cat), true);
    assert.equal(isCorrect("kitty", cat), true);
    assert.equal(isCorrect("feline", cat), true);
    assert.equal(isCorrect("dog", cat), false);
    assert.equal(isCorrect("kitten", { word: "cat", allowed: [] }), false);
    assert.equal(isCorrect("kitten", "cat"), false);
    assert.equal(isCorrect("red fox", { word: "fox", allowed: ["red fox"] }), true);
    assert.equal(isCorrect("red fox", { word: "fox", allowed: [] }), false);
});

test("isCorrect handles accents and non-Latin custom subjects", () => {
    assert.equal(isCorrect("CAFE", "café"), true);
    assert.equal(isCorrect("café", "cafe"), true);
    const korean = customSubject("고양이");
    assert.equal(isCorrect("고양이!", korean), true);
    assert.equal(isCorrect("강아지", korean), false);
});

test("isCorrect ignores articles and in/inside, on/on top of in scenes", () => {
    const catBox = SUBJECTS.find((subject) => subject.word === "cat in a box");
    const dogBoard = SUBJECTS.find((subject) => subject.word === "dog on a skateboard");
    const goldfishBowl = SUBJECTS.find((subject) => subject.word === "goldfish in a bowl");

    assert.equal(isCorrect("cat in a box", catBox), true);
    assert.equal(isCorrect("the cat in the box", catBox), true);
    assert.equal(isCorrect("cat inside a box", catBox), true);
    assert.equal(isCorrect("cat in box", catBox), true);
    assert.equal(isCorrect("cat inside box", catBox), true);
    assert.equal(isCorrect("dog on a skateboard", dogBoard), true);
    assert.equal(isCorrect("dog on top of a skateboard", dogBoard), true);
    assert.equal(isCorrect("dog on top of the skateboard", dogBoard), true);
    assert.equal(isCorrect("goldfish in a bowl", goldfishBowl), true);
    assert.equal(isCorrect("goldfish inside the bowl", goldfishBowl), true);

    // Scene phrasings in allowed count too, but a half answer does not.
    assert.equal(isCorrect("goldfish bowl", goldfishBowl), true);
    assert.equal(isCorrect("fish in a bowl", goldfishBowl), true);
    assert.equal(isCorrect("fishbowl", goldfishBowl), true);
    assert.equal(isCorrect("fish", goldfishBowl), false);
    assert.equal(isCorrect("goldfish", goldfishBowl), false);
    assert.equal(isCorrect("bowl", goldfishBowl), false);
    assert.equal(isCorrect("cat", catBox), false);
    assert.equal(isCorrect("box", catBox), false);
    assert.equal(isCorrect("dog", dogBoard), false);
    assert.equal(isCorrect("skateboard", dogBoard), false);

    // in and on stay different.
    assert.equal(isCorrect("dog in a skateboard", dogBoard), false);
    assert.equal(isCorrect("goldfish on a bowl", goldfishBowl), false);
});

test("parseGuess checks the reply and clips sure to 0..100", () => {
    assert.deepEqual(parseGuess({ guess: "  Cat   sat ", sure: 70 }), { guess: "Cat sat", sure: 70 });
    assert.deepEqual(parseGuess({ guess: "cat", sure: "65" }), { guess: "cat", sure: 65 });
    assert.deepEqual(parseGuess({ guess: "cat", sure: -5 }), { guess: "cat", sure: 0 });
    assert.deepEqual(parseGuess({ guess: "cat", sure: 250 }), { guess: "cat", sure: 100 });
    assert.deepEqual(parseGuess({ guess: "cat", sure: 0 }), { guess: "cat", sure: 0 });

    const bad = [
        null,
        undefined,
        [],
        "cat",
        {},
        { guess: "", sure: 50 },
        { guess: "   ", sure: 50 },
        { guess: 42, sure: 50 },
        { guess: "cat" },
        { guess: "cat", sure: "lots" },
        { guess: "cat", sure: NaN },
        { guess: "cat", sure: Infinity },
    ];
    for (const reply of bad) {
        assert.throws(() => parseGuess(reply), ModelReplyError);
    }
});

test("judgeGuess parses and judges in one step", () => {
    const subject = { word: "cat", allowed: ["kitten"] };
    assert.deepEqual(judgeGuess({ guess: "Kittens", sure: 80 }, subject), { guess: "Kittens", sure: 80, correct: true });
    assert.deepEqual(judgeGuess({ guess: "dog", sure: 20 }, subject), { guess: "dog", sure: 20, correct: false });
    assert.throws(() => judgeGuess({ guess: "cat" }, subject), ModelReplyError);
});

test("decideWinner covers only-one, earlier, surer, tie, and nobody", () => {
    assert.deepEqual(decideWinner(null, null), { winner: "nobody", reason: "none" });
    assert.deepEqual(decideWinner({ stroke: 12, sure: 85 }, null), { winner: "left", reason: "only-one" });
    assert.deepEqual(decideWinner(null, { stroke: 18, sure: 60 }), { winner: "right", reason: "only-one" });

    // Earlier checkpoint wins, even with a lower sure score.
    assert.deepEqual(decideWinner({ stroke: 6, sure: 40 }, { stroke: 12, sure: 95 }), { winner: "left", reason: "earlier" });
    assert.deepEqual(decideWinner({ stroke: 24, sure: 99 }, { stroke: 18, sure: 50 }), { winner: "right", reason: "earlier" });

    // Same checkpoint: higher sure wins.
    assert.deepEqual(decideWinner({ stroke: 12, sure: 85 }, { stroke: 12, sure: 70 }), { winner: "left", reason: "surer" });
    assert.deepEqual(decideWinner({ stroke: 12, sure: 60 }, { stroke: 12, sure: 80 }), { winner: "right", reason: "surer" });

    // Same checkpoint and same sure: draw.
    assert.deepEqual(decideWinner({ stroke: 12, sure: 75 }, { stroke: 12, sure: 75 }), { winner: "draw", reason: "tie" });
    assert.deepEqual(decideWinner({ stroke: 30, sure: 0 }, { stroke: 30, sure: 0 }), { winner: "draw", reason: "tie" });
});

test("firstCorrect returns the first correct guess or null", () => {
    const guesses = [
        { stroke: 6, guess: "dog", sure: 40, correct: false },
        { stroke: 12, guess: "cat", sure: 80, correct: true },
        { stroke: 18, guess: "cat", sure: 90, correct: true },
    ];
    assert.equal(firstCorrect(guesses).stroke, 12);
    assert.equal(firstCorrect([{ stroke: 6, guess: "dog", sure: 40, correct: false }]), null);
    assert.equal(firstCorrect(null), null);
});

test("checkpointsFor adds the last stroke and stays within the stroke count", () => {
    assert.deepEqual(checkpointsFor(40), [2, 4, 6, 9, 13, 18, 24, 30, 40]);
    assert.deepEqual(checkpointsFor(36), [2, 4, 6, 9, 13, 18, 24, 30, 36]);
    assert.deepEqual(checkpointsFor(30), [2, 4, 6, 9, 13, 18, 24, 30]);
    assert.deepEqual(checkpointsFor(24), [2, 4, 6, 9, 13, 18, 24]);
    assert.deepEqual(checkpointsFor(17), [2, 4, 6, 9, 13, 17]);
    assert.deepEqual(checkpointsFor(12), [2, 4, 6, 9, 12]);
    assert.deepEqual(checkpointsFor(8), [2, 4, 6, 8]);
    assert.deepEqual(checkpointsFor(6), [2, 4, 6]);
    assert.deepEqual(checkpointsFor(5), [2, 4, 5]);
    assert.deepEqual(checkpointsFor(3), [2, 3]);
    assert.deepEqual(checkpointsFor(2), [2]);
    assert.deepEqual(checkpointsFor(1), [1]);
    assert.deepEqual(checkpointsFor(0), []);
    assert.deepEqual(checkpointsFor(-4), []);
    assert.deepEqual(checkpointsFor(Number.NaN), []);
    assert.deepEqual(checkpointsFor("abc"), []);
});

test("checkpointsFor accepts a custom list and never repeats a stroke", () => {
    assert.deepEqual(checkpointsFor(15, [3, 9, 20]), [3, 9, 15]);
    assert.deepEqual(checkpointsFor(15, [6, 6, 12, 15]), [6, 12, 15]);
    assert.deepEqual(checkpointsFor(5, [6, 12]), [5]);
    assert.deepEqual(checkpointsFor(5, [2, 4]), [2, 4, 5]);
    assert.deepEqual(checkpointsFor(15, []), [15]);
});

test("raceCheckpoints follows the longer drawing", () => {
    assert.deepEqual(raceCheckpoints(15, 40), [2, 4, 6, 9, 13, 18, 24, 30, 40]);
    assert.deepEqual(raceCheckpoints(20, 14), [2, 4, 6, 9, 13, 18, 20]);
    assert.deepEqual(raceCheckpoints(8, 13), [2, 4, 6, 9, 13]);
    assert.deepEqual(raceCheckpoints(0, 0), []);
    for (const count of [10, 11, 16, 23, 31, 39, 40]) {
        const marks = checkpointsFor(count);
        assert.ok(marks.length <= count);
        assert.equal(marks.at(-1), count);
        assert.equal(new Set(marks).size, marks.length);
    }
});

test("pickRandom stays in range for edge random values", () => {
    const items = ["a", "b", "c"];
    assert.equal(pickRandom(items, () => 0), "a");
    assert.equal(pickRandom(items, () => 0.5), "b");
    assert.equal(pickRandom(items, () => 1), "c");
    assert.equal(pickRandom(items, () => 9), "c");
    assert.equal(pickRandom(items, () => -3), "a");
    assert.equal(pickRandom([], () => 0.5), null);
    assert.equal(pickRandom(null, () => 0.5), null);
});

test("SUBJECTS has 60 hand-written entries with allowed words", () => {
    assert.equal(SUBJECTS.length, 60);
    const words = new Set();
    for (const subject of SUBJECTS) {
        assert.equal(typeof subject.word, "string");
        assert.ok(subject.word.trim().length > 0);
        const key = subject.word.toLowerCase();
        assert.equal(words.has(key), false, `duplicate subject: ${key}`);
        words.add(key);
        assert.ok(Array.isArray(subject.allowed));
        assert.ok(subject.allowed.length >= 1, `no allowed words for ${key}`);
        const allowedSeen = new Set();
        for (const allowed of subject.allowed) {
            assert.equal(typeof allowed, "string");
            const clean = allowed.trim().toLowerCase();
            assert.ok(clean.length > 0);
            assert.notEqual(clean, key);
            assert.equal(allowedSeen.has(clean), false, `duplicate allowed word in ${key}: ${clean}`);
            allowedSeen.add(clean);
        }
        assert.equal(isCorrect(subject.word, subject), true);
        assert.equal(isCorrect(subject.allowed[0], subject), true);
    }
});

test("SUBJECTS leaves out quick words and includes scenes with alternatives", () => {
    const quick = [
        "sun", "moon", "star", "house", "tree", "fish", "car", "apple", "banana",
        "book", "key", "lock", "hat", "sock", "pizza", "umbrella", "snowman",
        "mountain", "crown", "ghost", "kite",
    ];
    const words = SUBJECTS.map((subject) => subject.word.toLowerCase());
    for (const word of quick) assert.equal(words.includes(word), false, `quick subject kept: ${word}`);

    const wanted = [
        "camel", "flamingo", "kangaroo", "hedgehog", "jellyfish", "seahorse", "snail",
        "peacock", "squirrel", "windmill", "teapot", "tractor", "helicopter", "submarine",
        "telescope", "cactus", "bagpipes",
    ];
    for (const word of wanted) assert.ok(words.includes(word), `missing subject: ${word}`);

    const scenes = SUBJECTS.filter((subject) => /\b(?:in|on|inside)\b/.test(subject.word));
    assert.ok(scenes.length >= 12, `only ${scenes.length} scene subjects`);
    for (const name of ["cat in a box", "goldfish in a bowl", "bird on a wire", "dog on a skateboard", "candle on a cupcake"]) {
        assert.ok(words.includes(name), `missing scene: ${name}`);
    }
    for (const scene of scenes) {
        assert.ok(scene.allowed.length >= 3, `too few alternatives for ${scene.word}`);
        for (const half of ["fish", "bowl", "cat", "box", "dog", "skateboard", "bird", "wire"]) {
            assert.equal(isCorrect(half, scene), false, `${half} counted for ${scene.word}`);
        }
    }
    const goldfish = SUBJECTS.find((subject) => subject.word === "goldfish in a bowl");
    for (const phrase of ["goldfish bowl", "fish in a bowl", "fishbowl"]) {
        assert.ok(goldfish.allowed.includes(phrase), `missing alternative: ${phrase}`);
        assert.equal(isCorrect(phrase, goldfish), true);
    }
});

test("customSubject keeps only the typed word and drops extra allowed words", () => {
    assert.deepEqual(customSubject("  Red   fox "), { word: "Red fox", allowed: [] });
    assert.equal(customSubject("   "), null);
    assert.equal(customSubject(""), null);
    assert.equal(customSubject(null), null);
    const custom = customSubject("red fox");
    assert.equal(isCorrect("red fox", custom), true);
    assert.equal(isCorrect("fox", custom), false);
    assert.equal(customSubject("x".repeat(80)).word.length, 40);
});

test("randomSubject always returns one of SUBJECTS", () => {
    for (const value of [0, 0.01, 0.5, 0.99, 1]) {
        const picked = randomSubject(() => value);
        assert.ok(SUBJECTS.includes(picked));
    }
    assert.equal(randomSubject(() => 0), SUBJECTS[0]);
    assert.equal(randomSubject(() => 0.999999), SUBJECTS[59]);
});

test("DEMO_ROUND is made of valid strokes and hand-written guesses", () => {
    for (const key of ["left", "right"]) {
        const side = DEMO_ROUND[key];
        const cleaned = parsePainting({ strokes: side.strokes });
        assert.equal(cleaned.length, side.strokes.length);
        assert.ok(cleaned.length >= MIN_STROKES);
        assert.ok(cleaned.length <= MAX_STROKES);
        for (const stroke of cleaned) {
            assert.ok(stroke.points.length >= 2 && stroke.points.length <= MAX_POINTS);
            assert.ok(stroke.width >= 1 && stroke.width <= 12);
            for (const [x, y] of stroke.points) {
                assert.ok(x >= 0 && x <= 100);
                assert.ok(y >= 0 && y <= 100);
            }
        }
        for (const guess of side.plannedGuesses) {
            assert.equal(isCorrect(guess.guess, DEMO_ROUND.subject), guess.correct, `${key} guess at ${guess.stroke}`);
            assert.ok(guess.sure >= 0 && guess.sure <= 100);
        }
    }
    const leftCorrect = firstCorrect(DEMO_ROUND.left.plannedGuesses);
    const rightCorrect = firstCorrect(DEMO_ROUND.right.plannedGuesses);
    assert.equal(leftCorrect.stroke, 9);
    assert.equal(rightCorrect.stroke, 13);
    for (const key of ["left", "right"]) {
        const side = DEMO_ROUND[key];
        assert.match(side.model, /Hand-drawn example/);
        const marks = checkpointsFor(side.strokes.length);
        for (const guess of side.plannedGuesses) assert.ok(marks.includes(guess.stroke), `${key} guess at ${guess.stroke} is not a checkpoint`);
    }
    assert.deepEqual(decideWinner(leftCorrect, rightCorrect), { winner: "left", reason: "earlier" });
});

test("app.js uses the new rule text, low guesser effort, and Photo finish text", () => {
    const source = readFileSync(new URL("../js/app.js", import.meta.url), "utf8");
    assert.ok(source.includes("after strokes 2, 4, 6, 9, 13, 18, 24, 30 and the last stroke"));
    assert.ok(source.includes('chatJson(GUESSER_MODEL, messages, { signal, reasoning_effort: "low" })'));
    assert.ok(source.includes("Photo finish"));
    assert.equal((source.match(/reasoning_effort/g) ?? []).length, 1);
    assert.ok(source.includes("Hand-drawn, not live model output."));
});
