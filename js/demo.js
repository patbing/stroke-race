// Hand-written example round for people who have not signed in.
// These strokes and guesses were written by hand. They are not live model output.

const LEFT_STROKES = [
    { color: "#1f2937", width: 3, points: [[26, 42], [28, 31], [35, 22], [45, 17], [56, 18], [66, 24], [73, 34], [75, 44], [72, 54], [64, 62], [52, 66], [40, 64], [31, 57], [26, 48], [26, 42]], why: "round head outline" },
    { color: "#1f2937", width: 3, points: [[30, 30], [33, 8], [46, 19]], why: "left ear shape" },
    { color: "#1f2937", width: 3, points: [[54, 19], [67, 8], [71, 30]], why: "right ear shape" },
    { color: "#f472b6", width: 2, points: [[35, 24], [37, 14], [43, 21]], why: "pink inside ear" },
    { color: "#f472b6", width: 2, points: [[58, 21], [64, 14], [67, 24]], why: "pink inside ear" },
    { color: "#15803d", width: 2.5, points: [[36, 39], [40, 35], [44, 38], [40, 42], [36, 39]], why: "left eye shape" },
    { color: "#15803d", width: 2.5, points: [[56, 39], [60, 35], [64, 38], [60, 42], [56, 39]], why: "right eye shape" },
    { color: "#111111", width: 4, points: [[40, 37], [40, 40]], why: "left pupil" },
    { color: "#111111", width: 4, points: [[60, 37], [60, 40]], why: "right pupil" },
    { color: "#e11d48", width: 2.5, points: [[47, 47], [53, 47], [50, 51], [47, 47]], why: "pink triangle nose" },
    { color: "#1f2937", width: 2, points: [[50, 51], [50, 55], [45, 58], [41, 56]], why: "left side of mouth" },
    { color: "#1f2937", width: 2, points: [[50, 55], [55, 58], [59, 56]], why: "right side of mouth" },
    { color: "#1f2937", width: 1.5, points: [[27, 50], [8, 46]], why: "top left whisker" },
    { color: "#1f2937", width: 1.5, points: [[27, 54], [9, 57]], why: "bottom left whisker" },
    { color: "#1f2937", width: 1.5, points: [[73, 50], [92, 46]], why: "top right whisker" },
    { color: "#1f2937", width: 1.5, points: [[73, 54], [91, 57]], why: "bottom right whisker" },
];

const RIGHT_STROKES = [
    { color: "#1f2937", width: 3, points: [[25, 44], [27, 32], [34, 22], [44, 17], [56, 17], [66, 22], [73, 32], [75, 44], [72, 55], [64, 63], [52, 67], [40, 65], [31, 58], [25, 50], [25, 44]], why: "round head outline" },
    { color: "#1f2937", width: 3, points: [[29, 29], [32, 7], [45, 18]], why: "left ear shape" },
    { color: "#1f2937", width: 3, points: [[55, 18], [68, 7], [71, 29]], why: "right ear shape" },
    { color: "#65a30d", width: 2.5, points: [[35, 39], [38, 34], [43, 35], [46, 40], [43, 44], [38, 44], [35, 39]], why: "green left eye" },
    { color: "#65a30d", width: 2.5, points: [[54, 40], [57, 34], [62, 35], [65, 40], [62, 44], [57, 44], [54, 40]], why: "green right eye" },
    { color: "#111111", width: 3, points: [[40, 36], [40, 42]], why: "left slit pupil" },
    { color: "#111111", width: 3, points: [[59, 36], [59, 42]], why: "right slit pupil" },
    { color: "#e11d48", width: 2.5, points: [[47, 48], [53, 48], [50, 51], [47, 48]], why: "small pink nose" },
    { color: "#1f2937", width: 2, points: [[50, 51], [50, 55], [45, 58], [40, 56]], why: "left smile line" },
    { color: "#1f2937", width: 2, points: [[50, 55], [56, 58], [60, 56]], why: "right smile line" },
    { color: "#1f2937", width: 1.5, points: [[25, 49], [7, 46]], why: "top left whisker" },
    { color: "#1f2937", width: 1.5, points: [[26, 53], [8, 56]], why: "bottom left whisker" },
    { color: "#1f2937", width: 1.5, points: [[75, 49], [93, 46]], why: "top right whisker" },
    { color: "#1f2937", width: 1.5, points: [[74, 53], [92, 56]], why: "bottom right whisker" },
    { color: "#b45309", width: 2.5, points: [[46, 22], [48, 29]], why: "left forehead stripe" },
    { color: "#b45309", width: 2.5, points: [[54, 21], [52, 28]], why: "right forehead stripe" },
];

export const DEMO_ROUND = Object.freeze({
    subject: { word: "cat", allowed: ["kitten", "kitty", "feline"] },
    left: {
        model: "Hand-drawn example A",
        strokes: LEFT_STROKES,
        plannedGuesses: [
            { stroke: 2, guess: "mouse", sure: 30, correct: false },
            { stroke: 4, guess: "fox", sure: 35, correct: false },
            { stroke: 6, guess: "rabbit", sure: 30, correct: false },
            { stroke: 9, guess: "cat", sure: 85, correct: true },
        ],
    },
    right: {
        model: "Hand-drawn example B",
        strokes: RIGHT_STROKES,
        plannedGuesses: [
            { stroke: 2, guess: "rabbit", sure: 25, correct: false },
            { stroke: 4, guess: "dog", sure: 35, correct: false },
            { stroke: 6, guess: "fox", sure: 25, correct: false },
            { stroke: 9, guess: "owl", sure: 40, correct: false },
            { stroke: 13, guess: "cat", sure: 70, correct: true },
        ],
    },
});
