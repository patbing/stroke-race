// Stroke Race: screens, playback, and drawing code. Network calls go through api.js.
import { chatJson, signedIn } from "./api.js";
import {
    COST_NOTE,
    MIN_STROKES,
    ModelReplyError,
    cleanStrokes,
    decideWinner,
    isCorrect,
    parseGuess,
    parsePainting,
    raceCheckpoints,
} from "./engine.js";
import { SUBJECTS, customSubject, randomSubject } from "./subjects.js";
import { DEMO_ROUND } from "./demo.js";

const PAINTER_MODELS = [
    "openai/gpt-6-luna",
    "mistralai/mistral-large-4",
    "tencent/hy4-flash",
    "z-ai/glm-5.3-flash",
];
const GUESSER_MODEL = "openai/gpt-6-luna";
const EXAMPLE_NOTE = "Example, no sign-in needed. Written by hand, not live model output.";
const BASE_STROKE_MS = 420;
const CANVAS_SIZE = 720;

const PAINTER_RULES = [
    "You are a painter in a drawing race. You draw with simple pen strokes.",
    "Never write letters, words, or numbers in the picture.",
    "Answer with JSON only. No markdown, no notes outside the JSON.",
    'Use this shape: {"strokes":[{"color":"#rrggbb","width":3,"points":[[x,y],[x,y]],"why":"short note"}]}',
    "Give 15 to 40 strokes. Each stroke has 2 to 24 points.",
    "x and y are numbers from 0 to 100. (0,0) is the top left corner. (100,100) is the bottom right.",
    "width is a number from 1 to 12. width 1 is thin, width 4 is bold.",
    "color must be a hex color like #1a1a1a or #e11d48.",
    "why says what the stroke adds, in six words or less.",
    "Draw the big shapes first. Then add details inside them.",
    "Keep the subject large and centered, and fill most of the canvas.",
].join(" ");

const GUESSER_RULES = [
    "You guess what a drawing shows. You see only the picture. You never see the secret word.",
    "Answer with JSON only. No markdown, no notes outside the JSON.",
    'Use this shape: {"guess":"one or two words","sure":75}',
    "guess is the thing the picture shows. Use one or two common words.",
    "sure is how sure you are, a number from 0 to 100.",
    "If the picture is still rough, still give your best guess and a lower sure score.",
].join(" ");

const hasDom = typeof document !== "undefined" && typeof window !== "undefined";
const app = hasDom ? document.querySelector("main") : null;
const liveRegion = hasDom ? document.getElementById("live") : null;

const state = {
    leftModel: PAINTER_MODELS[0],
    rightModel: PAINTER_MODELS[1],
    subject: SUBJECTS[0],
    hideSubject: false,
    screen: "boot",
    runToken: 0,
    abort: null,
    busy: false,
    startButton: null,
    round: null,
    play: null,
    human: null,
    dom: null,
};

let liveTimer = 0;

/** Build a DOM node. Text always goes in through textContent or text nodes. */
function h(tag, props, ...children) {
    const node = document.createElement(tag);
    if (props) {
        for (const [key, value] of Object.entries(props)) {
            if (value === null || value === undefined) continue;
            if (key === "class") node.className = value;
            else if (key === "text") node.textContent = value;
            else if (key.startsWith("on") && typeof value === "function") {
                node.addEventListener(key.slice(2).toLowerCase(), value);
            } else if (key === "value" || key === "checked" || key === "disabled" || key === "hidden" || key === "selected") {
                node[key] = value;
            } else if (value === true) node.setAttribute(key, "");
            else if (value !== false) node.setAttribute(key, String(value));
        }
    }
    const add = (child) => {
        if (child === null || child === undefined || child === false) return;
        if (Array.isArray(child)) child.forEach(add);
        else if (child instanceof Node) node.appendChild(child);
        else node.appendChild(document.createTextNode(String(child)));
    };
    children.forEach(add);
    return node;
}

function announce(message) {
    if (!liveRegion) return;
    window.clearTimeout(liveTimer);
    liveRegion.textContent = "";
    liveTimer = window.setTimeout(() => { liveRegion.textContent = message; }, 30);
}

function focusEl(node) {
    if (node && typeof node.focus === "function") {
        try { node.focus({ preventScroll: false }); } catch { node.focus(); }
    }
}

function cap(text) {
    return text.charAt(0).toUpperCase() + text.slice(1);
}

function sideTitle(key) {
    return key === "left" ? "Left painter" : "Right painter";
}

function sideName(round, key) {
    return `${sideTitle(key)} (${round[key].model})`;
}

function errorText(error, fallback) {
    const message = typeof error?.message === "string" ? error.message.trim() : "";
    if (!message) return fallback;
    if (/failed to fetch|networkerror|load failed/i.test(message)) {
        return "Could not reach Pollinations. Check your connection and try again.";
    }
    return message;
}

function isBadReply(error) {
    return error instanceof ModelReplyError || /did not answer in the expected form/i.test(String(error?.message ?? ""));
}

// ---------------------------------------------------------------------------
// Sign-in state and the start screen
// ---------------------------------------------------------------------------

function syncAuth() {
    const ready = signedIn();
    const button = state.startButton;
    if (!button || !button.isConnected) return;
    button.disabled = !ready;
    button.textContent = ready ? "Start race" : "Connect at the top right to play live";
}

if (hasDom) {
    window.setInterval(syncAuth, 400);
    window.addEventListener("focus", syncAuth);
    document.addEventListener("click", syncAuth);
}

function cancelCurrent() {
    state.runToken += 1;
    if (state.abort) {
        state.abort.abort();
        state.abort = null;
    }
    if (state.play) cancelPrefetch(state.play);
    state.busy = false;
    if (state.play?.raf) cancelAnimationFrame(state.play.raf);
    state.round = null;
    state.play = null;
    state.human = null;
    state.dom = null;
}

function renderStart({ focus = false, message = "" } = {}) {
    cancelCurrent();
    state.screen = "start";
    state.startButton = null;

    const subjectWord = h("strong", { class: "subject-word", id: "subject-word" });
    const subjectHint = h("span", { class: "hint", id: "subject-hint" });
    const customInput = h("input", {
        type: "text",
        id: "custom-subject",
        maxlength: "40",
        placeholder: "Or type your own",
        autocomplete: "off",
        spellcheck: "false",
    });
    const hideBox = h("input", { type: "checkbox", id: "hide-subject", checked: state.hideSubject });

    const updateSubjectDisplay = (spoken = false) => {
        if (hideBox.checked) {
            subjectWord.textContent = "Hidden until the end";
            subjectHint.textContent = "You will guess while the strokes appear.";
        } else {
            subjectWord.textContent = state.subject.word;
            subjectHint.textContent = state.subject.allowed.length
                ? `Also counts: ${state.subject.allowed.join(", ")}`
                : "Only this exact word counts.";
        }
        if (spoken) {
            announce(hideBox.checked
                ? "Subject is hidden until the end."
                : `Subject is ${state.subject.word}. ${subjectHint.textContent}`);
        }
    };

    const leftSelect = h("select", { id: "left-model" }, ...PAINTER_MODELS.map((model) => h("option", { value: model }, model)));
    leftSelect.value = state.leftModel;
    leftSelect.addEventListener("change", () => { state.leftModel = leftSelect.value; });
    const rightSelect = h("select", { id: "right-model" }, ...PAINTER_MODELS.map((model) => h("option", { value: model }, model)));
    rightSelect.value = state.rightModel;
    rightSelect.addEventListener("change", () => { state.rightModel = rightSelect.value; });

    const randomBtn = h("button", {
        type: "button",
        class: "btn ghost",
        onClick: () => {
            let next = randomSubject();
            for (let tries = 0; tries < 6 && next.word === state.subject.word; tries++) next = randomSubject();
            state.subject = next;
            customInput.value = "";
            updateSubjectDisplay(true);
        },
    }, "Random");

    const customForm = h("form", {
        class: "inline-form",
        onSubmit: (event) => {
            event.preventDefault();
            const next = customSubject(customInput.value);
            if (!next) {
                announce("Type a subject first.");
                customInput.focus();
                return;
            }
            state.subject = next;
            customInput.value = "";
            updateSubjectDisplay(true);
        },
    },
    h("label", { class: "sr-only", for: "custom-subject" }, "Your own subject"),
    customInput,
    h("button", { type: "submit", class: "btn ghost" }, "Use"));

    hideBox.addEventListener("change", () => {
        state.hideSubject = hideBox.checked;
        if (hideBox.checked) customInput.value = "";
        updateSubjectDisplay(true);
    });

    const startBtn = h("button", { type: "button", class: "btn primary", id: "start-btn" }, "Start race");
    startBtn.addEventListener("click", () => {
        if (state.busy) return;
        if (!signedIn()) {
            syncAuth();
            announce("Connect at the top right to play live.");
            return;
        }
        beginLiveRound({
            subject: state.subject,
            hideSubject: state.hideSubject,
            leftModel: state.leftModel,
            rightModel: state.rightModel,
        });
    });
    state.startButton = startBtn;

    const exampleBtn = h("button", {
        type: "button",
        class: "btn secondary",
        id: "example-btn",
        onClick: () => startDemoRound(state.hideSubject),
    }, "See an example");

    const heading = h("h2", { id: "start-title", tabindex: "-1" }, "First to be ", h("span", { class: "hl" }, "guessed"), " wins.");

    const section = h("section", { class: "start", "aria-labelledby": "start-title" },
        h("div", { class: "billboard" },
            h("p", { class: "kicker" }, "Two painters. One secret word. One guesser."),
            heading,
            h("p", { class: "lede" }, "Two models draw the same secret word, one stroke at a time. A third model sees only each canvas and tries to name it. The first painter to be guessed right wins."),
            h("ol", { class: "rules" },
                h("li", {}, h("b", { "aria-hidden": "true" }, "01"), h("span", {}, "Pick a subject, or let the app pick one. Hide it if you want to guess too.")),
                h("li", {}, h("b", { "aria-hidden": "true" }, "02"), h("span", {}, "Both painters send 15 to 40 strokes. Both canvases replay in the same beat.")),
                h("li", {}, h("b", { "aria-hidden": "true" }, "03"), h("span", {}, "The guesser looks early and often: after strokes 3, 6, 10, 15, 21, 28 and the last stroke. First right guess wins.")),
            ),
        ),
        h("div", { class: "setup" },
            h("div", { class: "model-grid" },
                h("div", { class: "field" }, h("label", { for: "left-model" }, "Left painter"), leftSelect),
                h("div", { class: "field" }, h("label", { for: "right-model" }, "Right painter"), rightSelect),
            ),
            h("div", { class: "subject-box" },
                h("div", { class: "subject-head" }, h("span", { class: "label" }, "Subject"), subjectWord),
                subjectHint,
                h("div", { class: "subject-actions" }, randomBtn, customForm),
            ),
            h("label", { class: "check", for: "hide-subject" }, hideBox, "Hide the subject (you guess too)"),
            h("div", { class: "start-actions" }, startBtn, exampleBtn),
            h("p", { class: "example-note" }, EXAMPLE_NOTE),
            h("p", { class: "cost-note" }, COST_NOTE),
        ),
    );

    app.replaceChildren(section);
    updateSubjectDisplay(false);
    syncAuth();
    if (message) announce(message);
    if (focus) focusEl(heading);
}

function backToStart() {
    renderStart({ focus: true, message: "Back at the setup." });
}

// ---------------------------------------------------------------------------
// Round data and live model requests
// ---------------------------------------------------------------------------

function makeRound({ demo, subject, hideSubject, left, right }) {
    const leftStrokes = Array.isArray(left.strokes) ? left.strokes : [];
    const rightStrokes = Array.isArray(right.strokes) ? right.strokes : [];
    const makeSide = (data, strokes) => ({
        model: data.model,
        strokes,
        guesses: [],
        correct: null,
        plannedGuesses: Array.isArray(data.plannedGuesses) ? data.plannedGuesses : [],
    });
    return {
        demo: Boolean(demo),
        subject: { word: subject.word, allowed: [...(subject.allowed ?? [])] },
        hideSubject: Boolean(hideSubject),
        left: makeSide(left, leftStrokes),
        right: makeSide(right, rightStrokes),
        maxStrokes: Math.max(leftStrokes.length, rightStrokes.length),
        checkpoints: raceCheckpoints(leftStrokes.length, rightStrokes.length),
    };
}

async function requestPainting(model, subject, signal) {
    const base = [
        { role: "system", content: PAINTER_RULES },
        { role: "user", content: `Draw this secret word as a picture: ${JSON.stringify(subject.word)}. Send JSON only.` },
    ];
    let problem = "";
    for (let attempt = 0; attempt < 2; attempt++) {
        const messages = attempt === 0 ? base : [
            ...base,
            { role: "user", content: `Your last reply could not be used: ${problem} Send the whole drawing again as JSON only. Use 15 to 40 strokes. Every stroke needs a hex color like #1a1a1a, a width from 1 to 12, and at least 2 points.` },
        ];
        let reply;
        try {
            reply = await chatJson(model, messages, { signal });
        } catch (error) {
            if (!isBadReply(error)) throw error;
            problem = error.message;
            continue;
        }
        let strokes;
        try {
            strokes = parsePainting(reply);
        } catch (error) {
            if (!(error instanceof ModelReplyError)) throw error;
            problem = error.message;
            continue;
        }
        if (strokes.length >= MIN_STROKES) return strokes;
        problem = `only ${strokes.length} usable strokes were left after cleaning.`;
    }
    const reason = problem.replace(/\.+\s*$/, "") || "bad form";
    throw new ModelReplyError(`Could not send enough usable strokes after two tries (${reason}).`);
}

async function requestGuess(dataUrl, signal) {
    const base = [
        { role: "system", content: GUESSER_RULES },
        {
            role: "user",
            content: [
                { type: "text", text: "What does this drawing show? Guess with one or two words." },
                { type: "image_url", image_url: { url: dataUrl } },
            ],
        },
    ];
    let problem = "";
    for (let attempt = 0; attempt < 2; attempt++) {
        const messages = attempt === 0 ? base : [
            ...base,
            { role: "user", content: `Your last reply could not be used: ${problem} Answer with JSON only, like {"guess":"object name","sure":60}.` },
        ];
        let reply;
        try {
            reply = await chatJson(GUESSER_MODEL, messages, { signal, reasoning_effort: "low" });
        } catch (error) {
            if (!isBadReply(error)) throw error;
            problem = error.message;
            continue;
        }
        try {
            return parseGuess(reply);
        } catch (error) {
            if (!(error instanceof ModelReplyError)) throw error;
            problem = error.message;
        }
    }
    const reason = problem.replace(/\.+\s*$/, "") || "bad form";
    throw new ModelReplyError(`The guesser did not send a usable guess after two tries (${reason}).`);
}

/** `kept` holds the strokes of a painter that already finished, so a retry pays only for the other one. */
async function beginLiveRound(opts, kept = {}) {
    cancelCurrent();
    state.screen = "arena";
    const token = state.runToken;
    const controller = new AbortController();
    state.abort = controller;
    state.busy = true;
    announce(kept.left || kept.right
        ? `Asking the ${kept.left ? "right" : "left"} painter again. The other drawing is kept.`
        : "Asking both painters for strokes. This can take a moment.");
    const wait = renderWaiting(opts, kept);

    const ask = (key, model) => requestPainting(model, opts.subject, controller.signal).then((strokes) => {
        if (token === state.runToken) wait.sideReady(key, strokes.length);
        return strokes;
    });
    const [leftResult, rightResult] = await Promise.allSettled([
        kept.left ?? ask("left", opts.leftModel),
        kept.right ?? ask("right", opts.rightModel),
    ]);
    if (token !== state.runToken) return;
    state.busy = false;

    const failures = [];
    if (leftResult.status === "rejected") {
        failures.push(`Left painter (${opts.leftModel}): ${cap(errorText(leftResult.reason, "The request failed."))}`);
    }
    if (rightResult.status === "rejected") {
        failures.push(`Right painter (${opts.rightModel}): ${cap(errorText(rightResult.reason, "The request failed."))}`);
    }
    if (failures.length) {
        const done = { left: leftResult.value, right: rightResult.value };
        if (done.left || done.right) {
            failures.push(`The ${done.left ? "left" : "right"} painter's drawing is kept. Try again asks only the ${done.left ? "right" : "left"} painter.`);
        }
        renderError(failures, () => beginLiveRound(opts, done));
        return;
    }

    const round = makeRound({
        demo: false,
        subject: opts.subject,
        hideSubject: opts.hideSubject,
        left: { model: opts.leftModel, strokes: leftResult.value },
        right: { model: opts.rightModel, strokes: rightResult.value },
    });
    startArena(round, token);
}

function renderWaiting(opts, kept = {}) {
    state.screen = "arena";
    const subjectText = opts.hideSubject ? "Hidden until the end" : opts.subject.word;
    const waitText = (key, model) => `${sideTitle(key)} (${model}): ${kept[key] ? `${kept[key].length} strokes ready.` : "asking for strokes..."}`;
    const leftLine = h("p", { class: "wait-line" }, waitText("left", opts.leftModel));
    const rightLine = h("p", { class: "wait-line" }, waitText("right", opts.rightModel));
    const leftCanvas = makeCanvas("Left canvas while waiting");
    const rightCanvas = makeCanvas("Right canvas while waiting");
    renderCanvas(leftCanvas, [], 0);
    renderCanvas(rightCanvas, [], 0);
    const heading = h("h2", { id: "wait-title", class: "arena-title", tabindex: "-1" }, "The painters are drawing.");

    const section = h("section", { class: "arena waiting", "aria-labelledby": "wait-title" },
        h("p", { class: "kicker" }, "Warm-up"),
        heading,
        h("p", { class: "result-subject" }, "Subject: ", h("strong", {}, subjectText)),
        h("div", { class: "boards" },
            h("figure", { class: "board" }, leftCanvas, h("figcaption", { class: "why" }, "Waiting for the left painter.")),
            h("figure", { class: "board" }, rightCanvas, h("figcaption", { class: "why" }, "Waiting for the right painter.")),
        ),
        h("div", { class: "wait-lines" }, leftLine, rightLine),
        h("p", { class: "status" }, kept.left || kept.right ? "The finished drawing is kept, so only one painter is asked." : "Both requests run at the same time."),
        h("div", { class: "start-actions" }, h("button", { type: "button", class: "btn ghost", onClick: backToStart }, "Back to setup")),
    );
    app.replaceChildren(section);
    focusEl(heading);

    return {
        sideReady(key, count) {
            const line = key === "left" ? leftLine : rightLine;
            const model = key === "left" ? opts.leftModel : opts.rightModel;
            if (line.isConnected) {
                line.textContent = `${key === "left" ? "Left" : "Right"} painter (${model}): ${count} strokes ready.`;
            }
        },
    };
}

function renderError(messages, onRetry) {
    state.screen = "error";
    state.busy = false;
    const heading = h("h2", { id: "error-title", class: "arena-title", tabindex: "-1" }, "That round did not start.");
    const retryBtn = h("button", {
        type: "button",
        class: "btn primary",
        id: "error-retry-main",
        onClick: () => {
            if (state.busy || retryBtn.disabled) return;
            retryBtn.disabled = true;
            onRetry();
        },
    }, "Try again");
    const section = h("section", { class: "panel error-panel", "aria-labelledby": "error-title" },
        h("p", { class: "kicker" }, "Stopped"),
        heading,
        h("p", { class: "lede" }, "Read the note below, then try again or change the setup."),
        h("ul", { class: "error-list" }, ...messages.map((text) => h("li", {}, text))),
        h("div", { class: "start-actions" },
            retryBtn,
            h("button", { type: "button", class: "btn ghost", onClick: backToStart }, "Back to setup"),
        ),
    );
    app.replaceChildren(section);
    announce(`The round stopped. ${messages.join(" ")}`);
    focusEl(heading);
}

function startDemoRound(hideSubject) {
    cancelCurrent();
    const round = makeRound({
        demo: true,
        subject: DEMO_ROUND.subject,
        hideSubject,
        left: {
            model: DEMO_ROUND.left.model,
            strokes: cleanStrokes(DEMO_ROUND.left.strokes),
            plannedGuesses: DEMO_ROUND.left.plannedGuesses,
        },
        right: {
            model: DEMO_ROUND.right.model,
            strokes: cleanStrokes(DEMO_ROUND.right.strokes),
            plannedGuesses: DEMO_ROUND.right.plannedGuesses,
        },
    });
    startArena(round, state.runToken);
}

// ---------------------------------------------------------------------------
// Canvas drawing
// ---------------------------------------------------------------------------

function makeCanvas(label) {
    const canvas = h("canvas", { class: "paper", role: "img", "aria-label": label });
    canvas.width = CANVAS_SIZE;
    canvas.height = CANVAS_SIZE;
    return canvas;
}

function drawStroke(ctx, stroke, fraction, originX, originY, size) {
    const points = stroke.points.map(([x, y]) => [originX + (x / 100) * size, originY + (y / 100) * size]);
    if (points.length < 2 || fraction <= 0) return;
    const lineWidth = Math.max(0.6, (stroke.width / 100) * size);
    let total = 0;
    for (let i = 1; i < points.length; i++) {
        total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    }
    ctx.save();
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (total === 0) {
        if (fraction >= 1) {
            ctx.beginPath();
            ctx.arc(points[0][0], points[0][1], lineWidth / 2, 0, Math.PI * 2);
            ctx.fill();
        }
    } else if (fraction >= 1) {
        ctx.beginPath();
        ctx.moveTo(points[0][0], points[0][1]);
        for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
        ctx.stroke();
    } else {
        let left = fraction * total;
        ctx.beginPath();
        ctx.moveTo(points[0][0], points[0][1]);
        for (let i = 1; i < points.length; i++) {
            const [x0, y0] = points[i - 1];
            const [x1, y1] = points[i];
            const segment = Math.hypot(x1 - x0, y1 - y0);
            if (left >= segment) {
                ctx.lineTo(x1, y1);
                left -= segment;
            } else {
                const t = segment > 0 ? left / segment : 0;
                ctx.lineTo(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
                break;
            }
        }
        ctx.stroke();
    }
    ctx.restore();
}

/** Draw strokes up to pos on a square area. Fractional pos draws part of a stroke. */
function drawStrokes(ctx, strokes, pos, originX, originY, size) {
    const upto = Math.floor(pos + 1e-9);
    const fraction = Math.max(0, Math.min(1, pos - upto));
    for (let i = 0; i < strokes.length && i < upto; i++) {
        drawStroke(ctx, strokes[i], 1, originX, originY, size);
    }
    if (fraction > 0 && upto < strokes.length) {
        drawStroke(ctx, strokes[upto], fraction, originX, originY, size);
    }
}

function renderCanvas(canvas, strokes, pos) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    drawStrokes(ctx, strokes, pos, 0, 0, CANVAS_SIZE);
}

// ---------------------------------------------------------------------------
// Next-checkpoint prefetch
// ---------------------------------------------------------------------------

function newPrefetchState() {
    return { cp: null, controller: null, sides: { left: null, right: null } };
}

/** Abort anything still in flight for the prefetch and forget its answers. */
function cancelPrefetch(play = state.play) {
    const prefetch = play?.prefetch;
    if (!prefetch) return;
    const waiting = ["left", "right"].some((key) => prefetch.sides[key]?.status === "pending");
    if (waiting && prefetch.controller) prefetch.controller.abort();
    play.prefetch = newPrefetchState();
}

function nextCheckpoint(play, round) {
    for (const cp of round.checkpoints) {
        if (!play.handled.has(cp) && cp > play.pos + 1e-6) return cp;
    }
    return null;
}

/** True once at least one side has guessed right, so the winner can no longer change. */
/** The example's guesses are already written, so a slider jump shows the ones it passed. */
function revealPlannedGuesses(round, pos) {
    for (const key of ["left", "right"]) {
        const side = round[key];
        for (const { stroke, guess, sure, correct } of side.plannedGuesses) {
            if (side.correct || stroke > pos + 1e-6) break;
            if (side.guesses.some((made) => made.stroke === stroke)) continue;
            const record = { stroke, guess, sure, correct: correct === true };
            side.guesses.push(record);
            if (record.correct) side.correct = record;
        }
    }
    updateStatusPanels();
}

function roundDecided(round) {
    return Boolean(round.left.correct || round.right.correct);
}

/** Draw strokes up to pos on an off-screen canvas with the same drawing code as the boards. */
function canvasDataUrlAt(strokes, pos) {
    const canvas = document.createElement("canvas");
    canvas.width = CANVAS_SIZE;
    canvas.height = CANVAS_SIZE;
    renderCanvas(canvas, strokes, pos);
    return canvas.toDataURL("image/png");
}

function abortError(message) {
    const error = new Error(message);
    error.name = "AbortError";
    return error;
}

function prefetchSignal(controller) {
    const roundSignal = state.abort?.signal;
    if (roundSignal && typeof AbortSignal.any === "function") {
        return AbortSignal.any([roundSignal, controller.signal]);
    }
    return controller.signal;
}

/**
 * Start one background guess request per eligible side for the next unhandled
 * checkpoint. Answers stay in play.prefetch until that checkpoint is reached.
 */
function startPrefetch(round, play, dom, token) {
    if (!round || !play || !dom || round.demo) return;
    if (token !== state.runToken || play.finished || play.checking) return;
    if (roundDecided(round)) {
        cancelPrefetch(play);
        return;
    }
    const cp = nextCheckpoint(play, round);
    if (cp === null || play.prefetch.cp === cp) return;
    cancelPrefetch(play);
    const sides = ["left", "right"].filter((key) => !round[key].correct);
    if (!sides.length) return;
    const controller = new AbortController();
    const prefetch = { cp, controller, sides: { left: null, right: null } };
    play.prefetch = prefetch;
    for (const key of sides) {
        const side = round[key];
        const entry = { cp, key, status: "pending", answer: null, error: null, promise: null };
        prefetch.sides[key] = entry;
        entry.promise = (async () => {
            try {
                const dataUrl = canvasDataUrlAt(side.strokes, cp);
                const answer = await requestGuess(dataUrl, prefetchSignal(controller));
                if (controller.signal.aborted) {
                    entry.status = "failed";
                    entry.error = abortError("The guess was cancelled.");
                    return entry;
                }
                entry.answer = { guess: answer.guess, sure: answer.sure };
                entry.status = "done";
            } catch (error) {
                entry.status = "failed";
                entry.error = error instanceof Error ? error : new Error(String(error));
            }
            return entry;
        })();
    }
}

// ---------------------------------------------------------------------------
// Arena playback
// ---------------------------------------------------------------------------

function beatNumber(pos, max = Infinity) {
    if (pos <= 0) return 0;
    return Math.min(max, Math.ceil(pos - 1e-9));
}

function shownCount(pos, count) {
    return Math.min(count, Math.max(0, Math.floor(pos + 1e-9)));
}

function captionFor(strokes, pos) {
    const count = strokes.length;
    if (!count || pos <= 0) return "Waiting for the first stroke.";
    if (pos >= count - 1e-9) {
        const last = strokes[count - 1];
        return last.why ? `Final stroke ${count}: ${last.why}` : `Final stroke ${count}.`;
    }
    const number = Math.max(1, Math.min(count, Math.ceil(pos - 1e-9)));
    const stroke = strokes[number - 1];
    return stroke.why ? `Stroke ${number}: ${stroke.why}` : `Stroke ${number}.`;
}

function guessLine(guess) {
    return `Stroke ${guess.stroke} - "${guess.guess}" - ${guess.sure}% sure - ${guess.correct ? "correct" : "not correct"}`;
}

function startArena(round, token) {
    if (token !== state.runToken) return;
    state.screen = "arena";
    state.round = round;
    state.human = { result: null };
    state.play = {
        pos: 0,
        playing: false,
        speed: 1,
        checking: false,
        finished: false,
        handled: new Set(),
        attempt: null,
        prefetch: newPrefetchState(),
        error: null,
        raf: 0,
        lastTs: 0,
        reducedMotion: window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false,
    };
    state.dom = buildArena(round, token);
    renderAll();
    updateStatusPanels();
    setPlaybackLocked(false);
    updatePlayButton();
    setArenaStatus("Playback started.");
    focusEl(state.dom.heading);
    announce(round.demo
        ? "Example round. Hand-drawn strokes, not live model output. Playback started."
        : "Both paintings are ready. Playback started.");
    resumePlayback(token, { silent: true });
}

function buildArena(round, token) {
    const subjectText = round.hideSubject ? "Hidden until the end" : round.subject.word;
    const leftCanvas = makeCanvas(`Left drawing by ${round.left.model}`);
    const rightCanvas = makeCanvas(`Right drawing by ${round.right.model}`);
    const leftWhy = h("figcaption", { class: "why" }, "Waiting for the first stroke.");
    const rightWhy = h("figcaption", { class: "why" }, "Waiting for the first stroke.");
    const leftStatus = h("span", { class: "side-status" }, "Ready.");
    const rightStatus = h("span", { class: "side-status" }, "Ready.");
    const clock = h("p", { class: "clock", id: "stroke-clock" }, `Stroke 0 / ${round.maxStrokes}`);

    const playBtn = h("button", { type: "button", class: "btn primary", id: "play-btn" }, "Play");
    const restartBtn = h("button", { type: "button", class: "btn ghost", id: "restart-btn" }, "From the start");
    const speedSel = h("select", { id: "speed-select" },
        h("option", { value: "1" }, "1x"),
        h("option", { value: "2" }, "2x"),
        h("option", { value: "4" }, "4x"));
    speedSel.value = "1";
    const slider = h("input", {
        type: "range",
        id: "stroke-slider",
        min: "0",
        max: String(round.maxStrokes),
        step: "1",
        value: "0",
    });
    const sliderOut = h("output", { for: "stroke-slider", id: "stroke-output" }, `0 / ${round.maxStrokes}`);

    const logLeft = h("ol", { class: "log-list" });
    const logRight = h("ol", { class: "log-list" });
    const hiddenLogNote = h("p", { class: "status", hidden: true }, "Guesses stay hidden until the end.");
    const logColumns = h("div", { class: "log-columns" },
        h("div", { class: "log-col" }, h("h4", {}, `Left painter: ${round.left.model}`), logLeft),
        h("div", { class: "log-col" }, h("h4", {}, `Right painter: ${round.right.model}`), logRight),
    );

    const arenaStatus = h("p", { class: "status", id: "arena-status" }, "");
    const errorTextNode = h("p", { class: "inline-error-text" }, "");
    const errorRetry = h("button", { type: "button", class: "btn primary", id: "error-retry" }, "Try again");
    const errorBox = h("div", { class: "inline-error", role: "group", "aria-label": "Guesser error", hidden: true },
        h("p", { class: "kicker" }, "The guesser stopped"),
        errorTextNode,
        h("div", { class: "start-actions" },
            errorRetry,
            h("button", { type: "button", class: "btn ghost", onClick: backToStart }, "Back to setup"),
        ),
    );

    let humanInput = null;
    let humanBtn = null;
    let humanMsg = null;
    let humanForm = null;
    if (round.hideSubject) {
        humanInput = h("input", {
            type: "text",
            id: "human-guess",
            maxlength: "60",
            placeholder: "Type what you see",
            autocomplete: "off",
            spellcheck: "false",
        });
        humanBtn = h("button", { type: "submit", class: "btn primary" }, "Guess");
        humanMsg = h("p", { class: "status", id: "human-status" }, "The subject is hidden. Race the models: type your guess at any time.");
        humanForm = h("form", {
            class: "human-guess",
            onSubmit: (event) => {
                event.preventDefault();
                submitHumanGuess(humanInput.value);
            },
        },
        h("label", { class: "label", for: "human-guess" }, "Your guess"),
        h("div", { class: "human-row" }, humanInput, humanBtn),
        humanMsg);
    }

    const heading = h("h2", { class: "sr-only", id: "arena-title", tabindex: "-1" }, `Live race: ${round.left.model} against ${round.right.model}`);

    const transport = h("div", { class: "transport", role: "group", "aria-label": "Playback controls" },
        playBtn,
        restartBtn,
        h("label", { class: "control", for: "speed-select" }, "Speed ", speedSel),
        h("label", { class: "control slider-control", for: "stroke-slider" }, "Stroke ", slider, sliderOut),
        h("button", { type: "button", class: "btn ghost exit", onClick: backToStart }, "Exit to setup"),
    );

    const children = [
        heading,
        h("div", { class: "scorebug" },
            h("div", { class: "score-side" },
                h("span", { class: "side-tag" }, "Left painter"),
                h("strong", { class: "side-model" }, round.left.model),
                leftStatus,
            ),
            h("div", { class: "score-middle" },
                h("p", { class: "subject-line" }, "Subject ", h("strong", {}, subjectText)),
                clock,
            ),
            h("div", { class: "score-side right" },
                h("span", { class: "side-tag" }, "Right painter"),
                h("strong", { class: "side-model" }, round.right.model),
                rightStatus,
            ),
        ),
    ];
    if (round.demo) children.push(h("p", { class: "example-note demo-note" }, EXAMPLE_NOTE));
    children.push(
        h("div", { class: "boards" },
            h("figure", { class: "board" }, leftCanvas, leftWhy),
            h("figure", { class: "board" }, rightCanvas, rightWhy),
        ),
        transport,
        errorBox,
    );
    if (humanForm) children.push(humanForm);
    children.push(
        h("section", { class: "guess-log", "aria-label": "Guess record" },
            h("h3", {}, "Guess record"),
            hiddenLogNote,
            logColumns,
        ),
        arenaStatus,
    );

    const section = h("section", { class: "arena", "aria-labelledby": "arena-title" }, ...children);
    app.replaceChildren(section);

    playBtn.addEventListener("click", () => {
        const play = state.play;
        if (!play || play.checking || play.finished) return;
        if (play.playing) pausePlayback();
        else resumePlayback(token);
    });
    restartBtn.addEventListener("click", () => {
        const play = state.play;
        if (!play || play.checking || play.finished) return;
        play.pos = 0;
        play.lastTs = 0;
        renderAll();
        resumePlayback(token, { silent: true });
        setArenaStatus("Playing again from the first stroke.");
        announce("Playing again from the first stroke.");
    });
    slider.addEventListener("input", () => {
        const play = state.play;
        if (!play || play.checking || play.finished) return;
        play.playing = false;
        play.pos = Math.max(0, Math.min(round.maxStrokes, Number(slider.value) || 0));
        if (play.prefetch.cp !== null && play.prefetch.cp <= play.pos + 1e-6) cancelPrefetch(play);
        renderAll();
        updatePlayButton();
        setArenaStatus(`Showing stroke ${Math.round(play.pos)} of ${round.maxStrokes}.`);
        announce(`Showing stroke ${Math.round(play.pos)} of ${round.maxStrokes}.`);
    });
    speedSel.addEventListener("change", () => {
        if (state.play) state.play.speed = Number(speedSel.value) || 1;
    });
    errorRetry.addEventListener("click", () => {
        const play = state.play;
        if (!play || !play.attempt || play.finished || !play.error) return;
        if (token !== state.runToken) return;
        errorRetry.disabled = true;
        errorBox.hidden = true;
        play.error = null;
        play.checking = true;
        updateStatusPanels();
        updatePlayButton();
        setPlaybackLocked(true);
        setArenaStatus(`Trying stroke ${play.attempt.cp} again.`);
        announce(`Trying stroke ${play.attempt.cp} again.`);
        attemptCheckpoint(token);
    });

    return {
        heading,
        leftCanvas,
        rightCanvas,
        leftWhy,
        rightWhy,
        leftStatus,
        rightStatus,
        clock,
        playBtn,
        restartBtn,
        speedSel,
        slider,
        sliderOut,
        logLeft,
        logRight,
        logColumns,
        hiddenLogNote,
        arenaStatus,
        errorBox,
        errorText: errorTextNode,
        errorRetry,
        humanForm,
        humanInput,
        humanBtn,
        humanMsg,
    };
}

function setArenaStatus(text) {
    if (state.dom?.arenaStatus) state.dom.arenaStatus.textContent = text;
}

function renderAll() {
    const { round, play, dom } = state;
    if (!round || !play || !dom) return;
    renderCanvas(dom.leftCanvas, round.left.strokes, play.pos);
    renderCanvas(dom.rightCanvas, round.right.strokes, play.pos);
    dom.leftWhy.textContent = captionFor(round.left.strokes, play.pos);
    dom.rightWhy.textContent = captionFor(round.right.strokes, play.pos);
    const beat = beatNumber(play.pos, round.maxStrokes);
    dom.clock.textContent = `Stroke ${beat} / ${round.maxStrokes}`;
    dom.slider.value = String(beat);
    dom.sliderOut.textContent = `${beat} / ${round.maxStrokes}`;
    dom.slider.setAttribute("aria-valuetext", `Stroke ${beat} of ${round.maxStrokes}`);
    const leftShown = shownCount(play.pos, round.left.strokes.length);
    const rightShown = shownCount(play.pos, round.right.strokes.length);
    dom.leftCanvas.setAttribute("aria-label", `Left drawing by ${round.left.model}: ${leftShown} of ${round.left.strokes.length} strokes shown.`);
    dom.rightCanvas.setAttribute("aria-label", `Right drawing by ${round.right.model}: ${rightShown} of ${round.right.strokes.length} strokes shown.`);
}

function updatePlayButton() {
    const { round, play, dom } = state;
    if (!round || !play || !dom) return;
    if (play.checking) {
        dom.playBtn.disabled = true;
        dom.playBtn.textContent = "Checking...";
        return;
    }
    if (play.finished) {
        dom.playBtn.disabled = true;
        dom.playBtn.textContent = "Done";
        return;
    }
    dom.playBtn.disabled = false;
    if (play.pos >= round.maxStrokes - 1e-6 && !play.playing) {
        dom.playBtn.textContent = roundDecided(round) || round.demo ? "See result" : "Ask the guesser";
        return;
    }
    dom.playBtn.textContent = play.playing ? "Pause" : "Play";
}

function setPlaybackLocked(locked) {
    const { dom } = state;
    if (!dom) return;
    dom.slider.disabled = locked;
    dom.speedSel.disabled = locked;
    dom.restartBtn.disabled = locked;
    if (locked) dom.playBtn.disabled = true;
    else updatePlayButton();
}

function sideStatus(round, play, key) {
    const side = round[key];
    const asking = Boolean(play.checking && play.attempt && !side.correct && !play.attempt[`${key}Done`]);
    if (play.error) return "Stopped. Use Try again.";
    if (round.hideSubject) {
        if (play.checking && play.attempt) return `Checkpoint at stroke ${play.attempt.cp}...`;
        if (side.guesses.length) return "Waiting for the reveal.";
        return "Drawing...";
    }
    if (side.correct) return `Guessed at stroke ${side.correct.stroke} - ${side.correct.sure}% sure.`;
    if (asking) return `Guessing at stroke ${play.attempt.cp}...`;
    if (play.checking) return "Waiting for the other canvas.";
    if (side.guesses.length) {
        const last = side.guesses[side.guesses.length - 1];
        return `Not yet. Last try: "${last.guess}" at stroke ${last.stroke}.`;
    }
    return "Drawing...";
}

function updateStatusPanels() {
    const { round, play, dom } = state;
    if (!round || !play || !dom) return;
    for (const key of ["left", "right"]) {
        const side = round[key];
        dom[`${key}Status`].textContent = sideStatus(round, play, key);
        if (!round.hideSubject) {
            const list = key === "left" ? dom.logLeft : dom.logRight;
            const items = side.guesses.length
                ? side.guesses.map((guess) => h("li", { class: guess.correct ? "correct" : "wrong" }, guessLine(guess)))
                : [h("li", { class: "empty" }, "No guesses yet.")];
            list.replaceChildren(...items);
        }
    }
    dom.logColumns.hidden = round.hideSubject;
    dom.hiddenLogNote.hidden = !round.hideSubject;
}

function submitHumanGuess(raw) {
    const { round, play, dom, human } = state;
    if (!round || !play || !dom || !human || human.result) return;
    const text = String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    if (!text) {
        dom.humanMsg.textContent = "Type a guess first.";
        announce("Type a guess first.");
        dom.humanInput.focus();
        return;
    }
    if (isCorrect(text, round.subject)) {
        const stroke = beatNumber(play.pos, round.maxStrokes);
        human.result = { stroke, guess: text };
        dom.humanInput.disabled = true;
        dom.humanBtn.disabled = true;
        dom.humanInput.value = "";
        dom.humanMsg.textContent = humanStrokeText(stroke, "You got it");
        announce(stroke === 0 ? "You got it before the first stroke." : `You got it at stroke ${stroke}.`);
    } else {
        dom.humanInput.value = "";
        dom.humanMsg.textContent = "Not it. Try again.";
        announce("Not it. Try again.");
    }
}

function nextStop(play, round) {
    for (const cp of round.checkpoints) {
        if (!play.handled.has(cp) && cp > play.pos + 1e-6) return { cp, checkpoint: true };
    }
    return { cp: round.maxStrokes, checkpoint: false };
}

function tick(ts, token) {
    const { round, play } = state;
    if (!round || !play || token !== state.runToken || play.finished) {
        if (play) play.raf = 0;
        return;
    }
    if (!play.playing || play.checking) {
        play.raf = 0;
        return;
    }
    if (!play.lastTs) play.lastTs = ts;
    const dt = Math.min(120, Math.max(0, ts - play.lastTs));
    play.lastTs = ts;
    const stop = nextStop(play, round);
    if (play.reducedMotion) {
        play.pos = stop.cp;
    } else {
        play.pos = Math.min(stop.cp, play.pos + (dt * play.speed) / BASE_STROKE_MS);
    }
    if (play.pos >= stop.cp - 1e-9) {
        play.pos = stop.cp;
        renderAll();
        if (stop.checkpoint) {
            play.raf = 0;
            runCheckpoint(stop.cp, token);
            return;
        }
        play.raf = 0;
        if (stop.cp >= round.maxStrokes) {
            finishRound(token);
            return;
        }
    } else {
        renderAll();
    }
    play.raf = requestAnimationFrame((nextTs) => tick(nextTs, token));
}

function pausePlayback() {
    const { round, play } = state;
    if (!round || !play) return;
    play.playing = false;
    updatePlayButton();
    setArenaStatus(`Paused at stroke ${beatNumber(play.pos, round.maxStrokes)}.`);
    announce(`Paused at stroke ${beatNumber(play.pos, round.maxStrokes)}.`);
}

function resumePlayback(token, { silent = false } = {}) {
    const { round, play } = state;
    if (!round || !play || token !== state.runToken || play.checking || play.finished) return;
    if (round.demo) revealPlannedGuesses(round, play.pos);
    if (play.pos >= round.maxStrokes) {
        // The slider can jump here past every checkpoint. Let the guesser see the finished drawings first.
        if (roundDecided(round) || round.demo) finishRound(token);
        else runCheckpoint(round.maxStrokes, token);
        return;
    }
    for (const cp of round.checkpoints) {
        if (cp <= play.pos + 1e-6) play.handled.add(cp);
    }
    play.playing = true;
    play.lastTs = 0;
    updatePlayButton();
    startPrefetch(round, play, state.dom, token);
    if (!play.raf) play.raf = requestAnimationFrame((ts) => tick(ts, token));
    if (!silent) {
        announce(play.pos <= 0
            ? "Playing from the first stroke."
            : `Playing from stroke ${beatNumber(play.pos, round.maxStrokes)}.`);
    }
}

async function runCheckpoint(cp, token) {
    const { round, play, dom } = state;
    if (!round || !play || !dom || token !== state.runToken || play.finished) return;
    play.playing = false;
    play.pos = cp;
    play.handled.add(cp);
    play.checking = true;
    play.error = null;
    play.attempt = { cp, leftDone: false, rightDone: false };
    dom.errorBox.hidden = true;
    renderAll();
    updateStatusPanels();
    setPlaybackLocked(true);
    updatePlayButton();
    setArenaStatus(`The guesser is looking at stroke ${cp}...`);
    announce(round.hideSubject
        ? `Paused at stroke ${cp}. The guesser is looking at stroke ${cp}.`
        : `The guesser is looking at stroke ${cp}. Asking about both canvases.`);
    await attemptCheckpoint(token);
}

async function attemptCheckpoint(token) {
    const { round, play, dom } = state;
    if (!round || !play || !dom || token !== state.runToken || !play.attempt) return;
    const attempt = play.attempt;
    const cp = attempt.cp;

    const tasks = ["left", "right"].map(async (key) => {
        const side = round[key];
        if (side.correct || attempt[`${key}Done`]) return;
        let answer;
        if (round.demo) {
            const planned = side.plannedGuesses.find((guess) => guess.stroke === cp);
            if (!planned) {
                attempt[`${key}Done`] = true;
                return;
            }
            answer = { guess: planned.guess, sure: planned.sure, correct: planned.correct === true };
        } else {
            const prefetched = play.prefetch?.cp === cp ? play.prefetch.sides[key] : null;
            if (prefetched) {
                if (prefetched.status === "pending") await prefetched.promise;
                if (token !== state.runToken) return;
                if (prefetched.status === "done") {
                    const stored = prefetched.answer;
                    answer = { guess: stored.guess, sure: stored.sure, correct: isCorrect(stored.guess, round.subject) };
                } else {
                    if (play.prefetch?.sides) play.prefetch.sides[key] = null;
                    throw prefetched.error ?? new Error("The guesser could not answer.");
                }
            } else {
                const dataUrl = dom[`${key}Canvas`].toDataURL("image/png");
                const parsed = await requestGuess(dataUrl, state.abort.signal);
                if (token !== state.runToken) return;
                answer = { guess: parsed.guess, sure: parsed.sure, correct: isCorrect(parsed.guess, round.subject) };
            }
        }
        if (token !== state.runToken) return;
        const record = { stroke: cp, guess: answer.guess, sure: answer.sure, correct: answer.correct };
        side.guesses.push(record);
        if (record.correct && !side.correct) side.correct = record;
        attempt[`${key}Done`] = true;
        updateStatusPanels();
        if (round.hideSubject) {
            announce(`${sideTitle(key)} answered at stroke ${cp}.`);
        } else if (record.correct) {
            announce(`${sideTitle(key)} guessed it at stroke ${cp}. The guess was "${record.guess}", ${record.sure} percent sure.`);
        } else {
            announce(`${sideTitle(key)} guessed "${record.guess}" at stroke ${cp}. Not correct yet.`);
        }
    });

    const settled = await Promise.allSettled(tasks);
    if (token !== state.runToken) return;
    const failed = settled.find((item) => item.status === "rejected");
    if (failed) {
        const message = errorText(failed.reason, "The guesser could not answer.");
        play.error = message;
        dom.errorText.textContent = message;
        dom.errorRetry.disabled = false;
        dom.errorBox.hidden = false;
        setArenaStatus("The guesser stopped. Use Try again or go back to setup.");
        announce(`Stopped at stroke ${cp}. ${message} Use Try again.`);
        updateStatusPanels();
        focusEl(dom.errorRetry);
        return;
    }

    cancelPrefetch(play);
    play.attempt = null;
    play.checking = false;
    play.error = null;
    setPlaybackLocked(false);
    renderAll();
    updateStatusPanels();
    if (cp >= round.maxStrokes) {
        finishRound(token);
        return;
    }
    play.playing = true;
    play.lastTs = 0;
    updatePlayButton();
    setArenaStatus(`Continuing after stroke ${cp}.`);
    announce(`Continuing after stroke ${cp}.`);
    if (!roundDecided(round)) startPrefetch(round, play, dom, token);
    if (!play.raf) play.raf = requestAnimationFrame((ts) => tick(ts, token));
}

function finishRound(token) {
    const { round, play, human } = state;
    if (!round || !play || token !== state.runToken || play.finished) return;
    cancelPrefetch(play);
    play.finished = true;
    play.playing = false;
    play.checking = false;
    if (play.raf) {
        cancelAnimationFrame(play.raf);
        play.raf = 0;
    }
    renderResult(round, human);
}

// ---------------------------------------------------------------------------
// Result cards and text
// ---------------------------------------------------------------------------

function outcomeFor(round) {
    return { ...decideWinner(round.left.correct, round.right.correct), left: round.left.correct, right: round.right.correct };
}

function outcomeTitle(round, outcome) {
    if (outcome.winner === "nobody") return "Nobody could tell";
    if (outcome.winner === "draw") return "Dead heat";
    return `${sideTitle(outcome.winner)} wins`;
}

function outcomeDetail(round, outcome) {
    const left = round.left.correct;
    const right = round.right.correct;
    if (outcome.winner === "nobody") return "Neither model guessed the subject by the last stroke.";
    if (outcome.winner === "draw") return `Photo finish: both models were guessed at stroke ${left.stroke}, each ${left.sure}% sure.`;
    const winKey = outcome.winner;
    const loseKey = winKey === "left" ? "right" : "left";
    const winner = round[winKey];
    const loser = round[loseKey];
    if (outcome.reason === "only-one") {
        return `${sideName(round, winKey)} was guessed at stroke ${winner.correct.stroke} (${winner.correct.sure}% sure). ${sideName(round, loseKey)} was never guessed right.`;
    }
    if (outcome.reason === "earlier") {
        return `${sideName(round, winKey)} was guessed at stroke ${winner.correct.stroke} (${winner.correct.sure}% sure). ${sideName(round, loseKey)} followed at stroke ${loser.correct.stroke} (${loser.correct.sure}% sure).`;
    }
    return `Photo finish: both were guessed at stroke ${winner.correct.stroke}. ${sideName(round, winKey)} was ${winner.correct.sure}% sure. ${sideName(round, loseKey)} was ${loser.correct.sure}% sure.`;
}

function humanStrokeText(stroke, prefix) {
    return stroke === 0 ? `${prefix} before the first stroke.` : `${prefix} at stroke ${stroke}.`;
}

function humanCompareLines(round, human) {
    const lines = [];
    if (!human) return lines;
    lines.push(human.result
        ? humanStrokeText(human.result.stroke, `You guessed it with "${human.result.guess}"`)
        : "You did not guess it before the end.");
    for (const key of ["left", "right"]) {
        const side = round[key];
        const who = sideName(round, key);
        const mine = human.result ? human.result.stroke : null;
        const theirs = side.correct ? side.correct.stroke : null;
        if (mine !== null && theirs !== null) {
            if (mine < theirs) lines.push(`You beat ${who}: stroke ${mine} to stroke ${theirs}.`);
            else if (mine > theirs) lines.push(`${who} beat you: stroke ${theirs} to stroke ${mine}.`);
            else lines.push(`You and ${who} both guessed it at stroke ${mine}.`);
        } else if (mine !== null) {
            lines.push(`You beat ${who}, who was never guessed right.`);
        } else if (theirs !== null) {
            lines.push(`${who} beat you: guessed at stroke ${theirs}.`);
        } else {
            lines.push(`Neither you nor ${who} guessed it.`);
        }
    }
    return lines;
}

function renderResult(round, human) {
    state.screen = "result";
    const outcome = outcomeFor(round);
    const title = outcomeTitle(round, outcome);
    const detail = outcomeDetail(round, outcome);

    const heading = h("h2", { id: "result-title", tabindex: "-1" }, title);
    const leftCanvas = makeCanvas(`Final left drawing by ${round.left.model}`);
    const rightCanvas = makeCanvas(`Final right drawing by ${round.right.model}`);
    renderCanvas(leftCanvas, round.left.strokes, round.left.strokes.length);
    renderCanvas(rightCanvas, round.right.strokes, round.right.strokes.length);

    const board = (key, canvas) => {
        const side = round[key];
        return h("figure", { class: "board" },
            canvas,
            h("figcaption", { class: "side-meta" },
                h("strong", {}, `${sideTitle(key)}: ${side.model}`),
                h("span", {}, side.correct ? `Guessed at stroke ${side.correct.stroke} - ${side.correct.sure}% sure` : "Never guessed right"),
            ),
        );
    };

    const logCol = (key) => {
        const side = round[key];
        const items = side.guesses.length
            ? side.guesses.map((guess) => h("li", { class: guess.correct ? "correct" : "wrong" }, guessLine(guess)))
            : [h("li", { class: "empty" }, "No guesses were made.")];
        return h("section", { class: "result-col" },
            h("h3", {}, `${sideTitle(key)}: ${side.model}`),
            h("ol", { class: "log-list" }, ...items),
        );
    };

    const blocks = [
        h("div", { class: "result-head" },
            h("p", { class: "kicker" }, round.demo ? "Example result" : "Final result"),
            heading,
            h("p", { class: "result-detail" }, detail),
        ),
    ];
    if (round.demo) blocks.push(h("p", { class: "example-note demo-note" }, EXAMPLE_NOTE));
    blocks.push(h("div", { class: "result-boards" }, board("left", leftCanvas), board("right", rightCanvas)));
    blocks.push(h("p", { class: "result-subject" },
        "The subject was ",
        h("strong", {}, round.subject.word),
        round.subject.allowed.length ? `. Also allowed: ${round.subject.allowed.join(", ")}.` : ". No other words counted.",
    ));

    const compareLines = round.hideSubject ? humanCompareLines(round, human) : [];
    if (compareLines.length) {
        blocks.push(h("section", { class: "human-compare", "aria-label": "You against the models" },
            h("h3", {}, "You against the models"),
            h("ul", {}, ...compareLines.map((line) => h("li", {}, line))),
        ));
    }

    blocks.push(h("div", { class: "result-lists" }, logCol("left"), logCol("right")));

    const resultStatus = h("p", { class: "status", id: "result-status" }, "");
    const saveBtn = h("button", { type: "button", class: "btn primary", id: "save-png" }, "Save result card (.png)");
    saveBtn.addEventListener("click", async () => {
        if (saveBtn.disabled) return;
        saveBtn.disabled = true;
        resultStatus.textContent = "Making the PNG...";
        try {
            await saveResultPng(round, human);
            resultStatus.textContent = "Saved the result card as a PNG file.";
            announce("Result card saved as a PNG file.");
        } catch (error) {
            const message = errorText(error, "Unknown error.");
            resultStatus.textContent = `Could not save the PNG: ${message}`;
            announce(`Could not save the PNG. ${message}`);
        } finally {
            saveBtn.disabled = false;
        }
    });

    const againBtn = h("button", {
        type: "button",
        class: "btn secondary",
        id: "again-btn",
        onClick: () => {
            if (againBtn.disabled || state.busy) return;
            againBtn.disabled = true;
            if (round.demo) {
                startDemoRound(round.hideSubject);
            } else {
                beginLiveRound({
                    subject: round.subject,
                    hideSubject: round.hideSubject,
                    leftModel: round.left.model,
                    rightModel: round.right.model,
                });
            }
        },
    }, round.demo ? "Play the example again" : "Race again");

    blocks.push(
        h("div", { class: "result-actions" },
            saveBtn,
            againBtn,
            h("button", { type: "button", class: "btn ghost", onClick: backToStart }, "Back to setup"),
        ),
        resultStatus,
    );

    app.replaceChildren(h("section", { class: "result", "aria-labelledby": "result-title" }, ...blocks));
    state.play = null;
    state.dom = null;

    let spoken = `${title}. ${detail}`;
    if (round.hideSubject && human) {
        spoken += human.result
            ? ` You guessed it at stroke ${human.result.stroke}.`
            : " You did not guess it.";
    }
    announce(spoken);
    focusEl(heading);
}

// ---------------------------------------------------------------------------
// Result PNG
// ---------------------------------------------------------------------------

function wrapText(ctx, text, maxWidth) {
    const clean = String(text ?? "").replace(/\s+/g, " ").trim();
    if (!clean) return [""];
    const tokens = [];
    for (const word of clean.split(" ")) {
        if (ctx.measureText(word).width <= maxWidth) {
            tokens.push(word);
            continue;
        }
        let part = "";
        for (const char of word) {
            const next = part + char;
            if (part && ctx.measureText(next).width > maxWidth) {
                tokens.push(part);
                part = char;
            } else {
                part = next;
            }
        }
        if (part) tokens.push(part);
    }
    const lines = [];
    let line = "";
    for (const token of tokens) {
        const next = line ? `${line} ${token}` : token;
        if (line && ctx.measureText(next).width > maxWidth) {
            lines.push(line);
            line = token;
        } else {
            line = next;
        }
    }
    if (line) lines.push(line);
    return lines.length ? lines : [""];
}

function downloadCanvasPng(canvas, filename) {
    return new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
            if (!blob) {
                reject(new Error("The browser could not make the PNG."));
                return;
            }
            const url = URL.createObjectURL(blob);
            const link = h("a", { href: url, download: filename });
            document.body.append(link);
            link.click();
            link.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 2000);
            resolve();
        }, "image/png");
    });
}

async function saveResultPng(round, human) {
    const W = 1200;
    const PAD = 56;
    const BOARD = 500;
    const GAP = 88;
    const HEAD = 10;
    const MAX_TEXT = W - PAD * 2;
    const DISPLAY = 'Impact, "Arial Black", "Arial Narrow", sans-serif';
    const BODY = '"Arial Narrow", Arial, Helvetica, sans-serif';
    const titleFont = `900 58px ${DISPLAY}`;
    const detailFont = `600 25px ${BODY}`;
    const nameFont = `700 24px ${BODY}`;
    const sideFont = `600 21px ${BODY}`;
    const headFont = `900 24px ${DISPLAY}`;
    const subFont = `700 23px ${BODY}`;
    const guessFont = `500 21px ${BODY}`;
    const footerFont = `600 18px ${BODY}`;

    const outcome = outcomeFor(round);
    const title = outcomeTitle(round, outcome);
    const detail = outcomeDetail(round, outcome);

    const measure = document.createElement("canvas").getContext("2d");
    if (!measure) throw new Error("Canvas is not available.");
    measure.font = titleFont;
    const titleLines = wrapText(measure, title.toUpperCase(), MAX_TEXT);
    measure.font = detailFont;
    const detailLines = wrapText(measure, detail, MAX_TEXT);

    const boardX = [PAD, PAD + BOARD + GAP];
    const names = [];
    const sideLines = [];
    for (const key of ["left", "right"]) {
        measure.font = nameFont;
        names.push(wrapText(measure, `${sideTitle(key)}: ${round[key].model}`, BOARD));
        measure.font = sideFont;
        sideLines.push(wrapText(measure, round[key].correct
            ? `Guessed at stroke ${round[key].correct.stroke} - ${round[key].correct.sure}% sure`
            : "Never guessed right", BOARD));
    }

    const logs = [];
    for (const key of ["left", "right"]) {
        const side = round[key];
        measure.font = subFont;
        const heading = wrapText(measure, `${sideTitle(key).toUpperCase()}: ${side.model}`, MAX_TEXT);
        measure.font = guessFont;
        const items = side.guesses.length
            ? side.guesses.flatMap((guess, index) => wrapText(
                measure,
                `${index + 1}. Stroke ${guess.stroke}: "${guess.guess}" - ${guess.sure}% sure - ${guess.correct ? "correct" : "not correct"}`,
                MAX_TEXT - 26,
            ))
            : ["No guesses were made."];
        logs.push({ heading, items });
    }

    let humanLines = null;
    const compare = round.hideSubject ? humanCompareLines(round, human) : [];
    if (compare.length) {
        measure.font = guessFont;
        humanLines = compare.flatMap((line) => wrapText(measure, line, MAX_TEXT - 26));
    }

    const titleTop = HEAD + 58;
    const titleLH = 62;
    const detailTop = titleTop + titleLines.length * titleLH + 8;
    const detailLH = 34;
    const boardsTop = detailTop + detailLines.length * detailLH + 24;
    const namesTop = boardsTop + BOARD + 22;
    const namesLH = 32;
    const sideTop = namesTop + Math.max(names[0].length, names[1].length) * namesLH + 2;
    const sideLH = 28;
    const logTitleTop = sideTop + Math.max(sideLines[0].length, sideLines[1].length) * sideLH + 34;
    let cursor = logTitleTop + 38 + 12;
    const logTops = [];
    for (const block of logs) {
        const headTop = cursor;
        cursor += block.heading.length * 30 + 4;
        const itemsTop = cursor;
        cursor += block.items.length * 29 + 20;
        logTops.push({ headTop, itemsTop });
    }
    let humanTop = null;
    if (humanLines) {
        humanTop = cursor;
        cursor += 32 + humanLines.length * 29 + 14;
    }
    const footerTop = cursor + 14;
    const H = footerTop + 14 + 24 + 30;

    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available.");
    ctx.textBaseline = "top";
    ctx.fillStyle = "#0a3528";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.035)";
    ctx.lineWidth = 1;
    for (let lineY = 0; lineY < H; lineY += 6) {
        ctx.beginPath();
        ctx.moveTo(0, lineY + 0.5);
        ctx.lineTo(W, lineY + 0.5);
        ctx.stroke();
    }
    ctx.fillStyle = "#ffd60a";
    ctx.fillRect(0, 0, W, HEAD);

    ctx.font = `700 21px ${BODY}`;
    ctx.fillText("STROKE RACE - RESULT", PAD, HEAD + 22);
    ctx.fillStyle = "#f3f8f4";
    ctx.font = titleFont;
    titleLines.forEach((line, index) => ctx.fillText(line, PAD, titleTop + index * titleLH));
    ctx.font = detailFont;
    ctx.fillStyle = "#dbe9e1";
    detailLines.forEach((line, index) => ctx.fillText(line, PAD, detailTop + index * detailLH));

    ["left", "right"].forEach((key, index) => {
        const x = boardX[index];
        ctx.fillStyle = "rgba(0, 0, 0, 0.3)";
        ctx.fillRect(x + 8, boardsTop + 8, BOARD, BOARD);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(x, boardsTop, BOARD, BOARD);
        drawStrokes(ctx, round[key].strokes, round[key].strokes.length, x, boardsTop, BOARD);
    });
    for (let index = 0; index < 2; index++) {
        const x = boardX[index];
        ctx.fillStyle = "#f3f8f4";
        ctx.font = nameFont;
        names[index].forEach((line, row) => ctx.fillText(line, x, namesTop + row * namesLH));
        ctx.fillStyle = "#c9dcd1";
        ctx.font = sideFont;
        sideLines[index].forEach((line, row) => ctx.fillText(line, x, sideTop + row * sideLH));
    }

    ctx.fillStyle = "#ffd60a";
    ctx.fillRect(PAD, logTitleTop + 1, 8, 24);
    ctx.font = headFont;
    ctx.fillText("GUESS RECORD", PAD + 18, logTitleTop);
    logs.forEach((block, index) => {
        const { headTop, itemsTop } = logTops[index];
        ctx.fillStyle = "#f3f8f4";
        ctx.font = subFont;
        block.heading.forEach((line, row) => ctx.fillText(line, PAD, headTop + row * 30));
        ctx.fillStyle = "#dbe9e1";
        ctx.font = guessFont;
        block.items.forEach((line, row) => ctx.fillText(line, PAD + 26, itemsTop + row * 29));
    });
    if (humanLines) {
        ctx.fillStyle = "#ffd60a";
        ctx.fillRect(PAD, humanTop + 1, 8, 24);
        ctx.font = headFont;
        ctx.fillText("YOU AGAINST THE MODELS", PAD + 18, humanTop);
        ctx.fillStyle = "#dbe9e1";
        ctx.font = guessFont;
        humanLines.forEach((line, row) => ctx.fillText(line, PAD + 26, humanTop + 34 + row * 29));
    }

    ctx.fillStyle = "#ffd60a";
    ctx.fillRect(PAD, footerTop, MAX_TEXT, 2);
    ctx.fillStyle = "#c9dcd1";
    ctx.font = footerFont;
    ctx.fillText(round.demo
        ? "Example round. Hand-drawn, not live model output."
        : "Stroke Race - two painters, one guesser.", PAD, footerTop + 14);

    await downloadCanvasPng(canvas, "stroke-race-result.png");
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

if (hasDom && app) renderStart();

export const __testing = {
    state,
    makeRound,
    beginLiveRound,
    startArena,
    startPrefetch,
    cancelPrefetch,
    attemptCheckpoint,
    cancelCurrent,
    backToStart,
    renderResult,
    requestGuess,
};
