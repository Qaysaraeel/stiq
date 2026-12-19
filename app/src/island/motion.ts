import type { Transition } from "motion/react";

export const spring: Transition = { type: "spring", stiffness: 260, damping: 20 };
/// Swing of a card around its peg after it lands or moves.
export const swing = { rotate: [0, 6, -4, 2, 0], transition: { duration: 0.9, ease: "easeOut" } } as const;
export const STAGGER_S = 0.03;
/// Extra sag when the rope bounces on an event.
export const BOUNCE = 12;
