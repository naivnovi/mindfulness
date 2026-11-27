/*
  BREATHING PRACTICES
  ===================
  Each practice is a list of steps that repeats until the chosen
  length (3, 5 or 10 minutes) is reached.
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
    pattern: [["in", 4], ["out", 6]]
  },
  {
    title: "Box breathing",
    description: "Four equal sides: in, hold, out, hold. Steady and grounding.",
    pattern: [["in", 4], ["hold", 4], ["out", 4], ["hold", 4]]
  },
  {
    title: "4 · 7 · 8",
    description: "A slow, deep rhythm with a long hold. If the hold feels like too much, try Calming breath instead.",
    pattern: [["in", 4], ["hold", 7], ["out", 8]]
  },
  {
    title: "Balanced breath",
    description: "Even, gentle breaths, about five and a half each way.",
    pattern: [["in", 5.5], ["out", 5.5]]
  },
  {
    title: "Sighing breath",
    description: "Two breaths in through the nose, then one long, slow sigh out through the mouth.",
    pattern: [["in", 2.5], ["in", 1.5], ["out", 7]]
  }
];
