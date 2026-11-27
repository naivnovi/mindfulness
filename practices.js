/*
  BREATHING PRACTICES
  ===================
  Each practice is a list of steps that repeats for a number of rounds.
  A step is: [what to do, seconds]
    "in"   – breathe in   (circle grows)
    "out"  – breathe out  (circle shrinks)
    "hold" – hold         (circle stays still)
  You can add your own, or change the numbers.
*/
window.PRACTICES = [
  {
    title: "Calming breath",
    description: "A longer out-breath slows the heart and settles the mind.",
    pattern: [["in", 4], ["out", 6]],
    rounds: 12
  },
  {
    title: "Box breathing",
    description: "Four equal sides: in, hold, out, hold. Steady and grounding.",
    pattern: [["in", 4], ["hold", 4], ["out", 4], ["hold", 4]],
    rounds: 8
  },
  {
    title: "4 · 7 · 8",
    description: "A deep, slow rhythm to unwind, or to help you fall asleep.",
    pattern: [["in", 4], ["hold", 7], ["out", 8]],
    rounds: 4
  },
  {
    title: "Balanced breath",
    description: "Even, gentle breaths, about five and a half each way.",
    pattern: [["in", 5.5], ["out", 5.5]],
    rounds: 16
  },
  {
    title: "Sighing breath",
    description: "Two breaths in through the nose, then one long sigh out. A quick reset.",
    pattern: [["in", 2.5], ["in", 1.5], ["out", 7]],
    rounds: 6
  }
];
