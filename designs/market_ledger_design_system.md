---
name: "Market Ledger"
description: "Warm editorial financial board game aesthetic pairing Financial Times-inspired typography with tactile tabletop card clarity."
---

## Overview

Market Ledger is an educational, turn-based stocks and shares board game designed for calm, thoughtful decision-making rather than high-frequency trading stress. The aesthetic blends a **modern Financial Times editorial sensibility** with the **tactile clarity of a tabletop card game**. Warm paper cream surfaces, crisp white cards with subtle ink rules, and classic serif headlines create an approachable, unhurried reading experience where every price movement and company report feels like turning the page of a well-printed financial gazette.

## Colors

The palette anchors on warm paper and deep slate ink, reserving saturated hues strictly for market direction and dividend highlights.

- **Paper Cream (`#FAF7F2`) & Crisp White (`#FFFFFF`):** Establish a warm, glare-free reading surface with clear card separation.
- **Deep Slate Ink (`#1C242B`):** Primary ink for headlines, body copy, and tabular figures, softened by warm stone borders (`#E5DFD3`).
- **British Racing Green (`#1B6B4E`):** Primary interactive action color and semantic indicator for gains and Bull Market conditions.
- **Muted Terracotta Red (`#C04438`):** Semantic indicator for losses and Bear Market conditions.
- **Warm Brass Gold (`#B8862B`):** Semantic accent for dividends, unlocked achievements, and editorial highlights. For small text on light surfaces, use `brass-ink` (`#7F5700`) or `brass-container` (`#FFEEDA`) with `on-brass-container` (`#432C00`) to ensure 4.5:1 contrast.

```yaml
colors:
  paper-cream: "#FAF7F2"
  card-white: "#FFFFFF"
  ink-border: "#E5DFD3"
  slate-ink: "#1C242B"
  racing-green: "#1B6B4E"
  terracotta-red: "#C04438"
  brass-gold: "#B8862B"
  primary: "#1B6B4E"
  on-primary: "#FFFFFF"
  primary-container: "#E6F4EE"
  on-primary-container: "#003826"
  secondary: "#7F5700"
  on-secondary: "#FFFFFF"
  secondary-container: "#FFEEDA"
  on-secondary-container: "#432C00"
  error: "#C04438"
  on-error: "#FFFFFF"
  error-container: "#FFEDEA"
  on-error-container: "#680103"
  surface: "#FAF7F2"
  surface-card: "#FFFFFF"
  surface-subtle: "#F3EFE6"
  on-surface: "#1C242B"
  on-surface-muted: "#575F67"
  outline: "#E5DFD3"
  outline-strong: "#CFC7B8"
  scrim: "#1C242B"
```

## Typography

Market Ledger uses a three-voice editorial hierarchy: **Playfair Display** for headlines, wordmarks, and company titles; **Raleway** for clean, legible geometric UI labels and company reports; and **Source Code Pro** with `tabular-nums` for prices, percentages, and share counts so columns align vertically.

```yaml
typography:
  display-lg:
    fontFamily: "Playfair Display"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 42px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Playfair Display"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.3px
  headline-lg:
    fontFamily: "Playfair Display"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 30px
    letterSpacing: -0.2px
  headline-md:
    fontFamily: "Playfair Display"
    fontSize: 20px
    fontWeight: 700
    lineHeight: 26px
    letterSpacing: -0.1px
  headline-sm:
    fontFamily: "Playfair Display"
    fontSize: 17px
    fontWeight: 700
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Raleway"
    fontSize: 16px
    fontWeight: 500
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Raleway"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 21px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Raleway"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Raleway"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Raleway"
    fontSize: 13px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0.2px
  label-sm:
    fontFamily: "Raleway"
    fontSize: 12px
    fontWeight: 700
    lineHeight: 14px
    letterSpacing: 0.5px
  mono-lg:
    fontFamily: "Source Code Pro"
    fontSize: 20px
    fontWeight: 700
    lineHeight: 24px
    letterSpacing: -0.3px
  mono-md:
    fontFamily: "Source Code Pro"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: -0.2px
  mono-sm:
    fontFamily: "Source Code Pro"
    fontSize: 13px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0px
```

## Layout & Spacing

Designed mobile-first for a `390px` viewport with generous touch targets (`44px` minimum height on all interactive buttons and rows) and clean tablet scaling (`max-w-2xl` centered column on `md:` and above, with multi-column metric grids expanding cleanly). Spacing follows a strict `4px` / `8px` grid so cards, gutters, and typography sit on an orderly editorial baseline.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  section: 32px
  page-margin: 16px
```

## Elevation & Depth

Market Ledger uses a **flat, low-contrast outline** strategy inspired by printed ledger cards. Hierarchy is conveyed through surface contrast (`#FFFFFF` cards resting on `#FAF7F2` paper cream) and crisp `1px` `#E5DFD3` ink borders rather than drop shadows or gradients. Sticky headers and bottom action bars use solid `#FAF7F2` or `#FFFFFF` surfaces with a `1px` `#E5DFD3` divider rule—never backdrop blur or glassmorphism.

## Shapes

Cards and containers use a consistent `12px` corner radius (`rounded-md`) to evoke rounded tabletop playing cards, while buttons use `8px` (`rounded`) and status pills use `9999px` (`rounded-full`).

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

Interactions feel tactile and immediate, like sliding a card across felt or flipping a ledger page. State transitions are crisp and never decorative.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Calm, plain-spoken, and encouraging—like a knowledgeable friend explaining the market over coffee. Avoid Wall Street jargon, exclamation-mark hype, or punishing failure language.
- **Capitalisation:** Sentence case for reports and explanations; Title Case for Chapter titles, Company names, and primary CTAs; uppercase tracking for compact market-mood pills (`BULL MARKET`).
- **Numbers & Currency:** Prefix with `£`, use comma separators for thousands (`£12,480`), and show signed percentages (`+4.1%`, `-8.2%`) in `tabular-nums` monospace.
- **Action Labels:** Specific verb-first labels (`Continue Quarter 6`, `End Quarter 6`, `Fetch & Validate`, `Install Pack`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Modal** → `@components/modal.html` — `modal-standard`, `modal-alert`, `modal-drawer`
