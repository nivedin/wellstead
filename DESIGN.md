# Design standard

Every screen of the app, new or reworked, is held to this. It comes from One at a Time, the workout view seen from beside the bar, which the owner made the standard for the whole app on 2026-12-25.

See it: the design canvas's page "One at a Time" (https://claude.ai/artifact/SsNCqxecGwQTrCi8GGHe7m#page-one), the same screens live on one phone (https://claude.ai/artifact/1p2vyuaLnoR2ExKvk1Wk81), and the Table in the app itself (`src/components/table/`), a list brought up to it.

## The rules

1. **One thing fills the screen.** Each screen has one hero: a number, or an object. Someone standing a metre away sees what matters. Everything else is small, quiet, or gone.
2. **Depth, not boxes.** The hero number stands inside the scene, behind the near object and in front of the far one. No card, outline or divider goes round the hero. The page is a plain stage with one soft pool of light.
3. **Real things, really lit.** Our own body and our own equipment, rendered in Blender or drawn on the phone to match it, with one family of lights and cameras, sharp at the phone's own scale. No stock pictures, no clip art, no gradient standing in for a picture.
4. **The object is the interface.** A change of state happens to something in the picture. Plates slide on as the weight goes up. The bar heats up when a set is logged, then it is the rest timer. Muscles light up as they work. A new panel or badge comes only when no object can say it.
5. **Colour means something is alive.** The page is black and white. The accent goes on working muscles, a gain, the bar's glow, the line a rest runs down, the field being typed in, a caret and a text link, and nowhere else. The main button is white on dark and ink on light, never the accent. Heart red is only for heart rate.
6. **One main button, always in the same place,** and it says exactly what it will do: "Log Set 3 of 4". Next to it, at most two round quiet buttons. The rest is in the ••• menu.
7. **Few words.** No helper text, no captions, no label the picture already gives.
8. **Motion has a cause.** The bar goes down and comes up, then it glows; the clock appears on it. Things come from where they were, also from one page to the next. No bounce, no loops for show, nothing longer than it needs to be.
9. **Light mode is its own picture,** not dark mode turned over: a porcelain body, an ink number, an accent bar.
10. **It still behaves like the phone.** 60 frames a second, touches 44 pt or larger, safe areas, the system's text size, screen readers, and Reduce Motion, where scenes only fade.
11. **A new look never loses anything.** A screen that's restyled keeps everything it showed and did, each in a place as easy to find. List it all before the first mock-up, and check the list again at the end.

## Screens that are mostly lists

Settings, the Table, History and pickers are lists because a list is their job. The standard there is the same discipline, not a scene in every page: one hero at most, one accent, quiet rows, nothing decorative, few words. A 3D scene goes in only where it says something the list can't.

The Table is the example. Its rows are plain text on the stage, with no boxes: done ones in full light, the next one in a pool of it, the rest dim. The one box is round the number being typed, a ring in the accent with the caret in it. With nothing being typed there's no mark on any number, as a small lit line under one was taken for a cursor; − and + say what they change instead. At the foot are the main button and one line of words, and the table fades out over them; a rest, or a set being timed, stands there as one large clock on a line that runs. A loaded bar stood there first, saying the set over again, and the owner took it out: beside a list, an object that only repeats what a row says is decoration, and it takes the room of two exercises.

## The two tabs, and Profile

Today, Workout and Profile are the example for a page that scrolls. Profile was a tab too, until the owner had it moved to the top: it's opened by the round button at the right of both, with your photo or your first letter. The first screen is one picture with one thing to do, sized to end just over the tab bar on any phone: the day in giant letters over the part of the body it's for, one large body that stands for whichever workout is chosen, your own body on its turntable. After it come lists on the page itself, with no cards and no dividers, 72 points from one section to the next. A small lifter stands at a row's right only where they say which exercise or workout it is.

**Near, and in giant letters.** Today was a whole lifter with the workout's name standing on their bar, and the owner took it out for one that's cleaner: the chest, the back or the legs, near, and over its foot the name, as large as the page is wide. The first ones were so near that they were only stripes; the owner had them taken from further off: it has to be a body on sight, with the shoulders, the waist or both legs in view, and going into the dark over the neck. The muscles are drawn in lines of light that run the way they pull. The lines are the page's one colour, and what changes is their light: up as sets are done, all of it once the workout's finished, low and cold on a rest day. The letters stand still in front while the body stays behind as the page goes.

**One body, which changes.** Workout first had a line of lifters, one for each template, and the owner took it out: too many bodies, too close together. Now there's one, large, and choosing another workout lights other muscles, turns it and takes the camera there, while the names say which is which. Lifts on Profile is the same: four rows beside one lifter who does the chosen one, not a lifter for each. Whenever something is one of several, show one and let it change.

**One object through every page.** Onboarding had a scene for each question, with someone holding a bar, and cut from one to the next. The owner took the person out and asked for pages that flow. Now the logo comes apart into sixty pieces, they make each page's picture, and they're the logo again at the end. What's on a page becomes what's on the next, the finger can take it there and back, and the button stays where it is.

**Choosing comes before opening.** The first tap on a row chooses it and changes the picture beside it; the chosen one, tapped, opens its page. A line is read by a finger along it, in the figures already there, so nothing new comes up over it.

Water, steps and weight are plain figures. They had pictures too in the mock-ups, and the owner took them out: with so many things on one page asking to be looked at, none of them is the hero.

A tab has one live drawing at most. Everything else is a picture made once and kept, so a page costs nothing while it's still.

## From one page to the next

The owner picked this out of three on 2026-12-28, and asked for it wherever it fits: subtle, and like one page going on.

**Where what's tapped is on the next page too, it goes there itself.** Start is the example. The workout's name goes up and is the next page's title. The button goes down to where that page has its own, and its words change on the way. The body doesn't move at all: the muscles count the seconds, in light. Everything that isn't on both pages fades, first to go and last to come, and never while something else needs looking at.

**The way back is the same way.** What went up comes down again, to where it was, even when the page has been scrolled since.

**Only what's really the same thing goes.** A name goes to the same name, a number to the same number, a near body to where the whole one stands. A page that has nothing of the one before it, like Settings, water or a sheet, comes the phone's own way: a move made up for it would be decoration. Tabs are side by side, so nothing goes between them.

**Nobody waits for it.** It takes half a second, the page under it is there before it's over, and a tap in the middle counts. It never bounces. With Reduce Motion one page fades to the other.

## The first screen and the questions

The first screen says what the app is before it shows anything off: the logo, the name and what it does, then the picture, each at full quality. The owner turned down art without the words, and the words with little art. Its hero is the logo itself, the lamp of a dark room.

A question is answered by its picture. A name stands on the bar, plates go on with the years, the light comes up someone as their protein is worked out. The answers are lines of type with no boxes, and the main button is quiet, **Skip**, until there's one.

A picture that only counts isn't an answer. The days someone trains were first a number over a plate cut in as many parts, and the owner couldn't tell what it was, or which days were rest. Now each day is a plate on a bar with its workout or Rest under it, and the one that's touched says in large type what it is and what it trains. Where an answer makes something, like a plan, show what it makes, in words anyone can read.

A number that's turned stands behind someone on a plinth whose edge is its dial: a weight, a height, grams, a time at night. The protein page is the same picture, so what was learned once is known there.

A form is the same. Build My Program was a list with four menus, and the owner found it plain: now what's chosen is seen in what one lifter does, who puts down what they hold and goes on to the next. A few things to choose one of stand side by side on a track, and what's under the chosen one goes along it with the finger. In large type there's no track: the chosen one has its light, the next ones stand dim beside it, and a finger takes them along (a day's workout in onboarding, the workouts on their tab). Things to have or not are pills: there or not, and in the accent only the one in the lifter's hands.

## The pages that open

A past workout is what it came to, as large as it goes, with the body that did it in front. An exercise is its rep, done over and over, then what's come of it. Water, steps and weight, plain figures on Today, have their object back on a page of their own: a bottle that fills, stairs that light, someone on the scales. Everything else that opens is a list, and gets the discipline, not a scene.

**The way out says what the page is.** An arrow goes back, a chevron puts down what came up over a tab, a cross closes a job. It's always in the same place, and the page's name goes up beside it once it's scrolled away.

**A button that can't be used yet stands there quietly,** and lights up when it can. Better still, it says what's missing and does that: with an exercise still to choose, Apply is **Choose 1 Exercise** and opens the list.

**A sheet asks one thing.** A time is its figure over a ruler, with the usual ones as words under it. What takes something away for good is the one red button, and the way out of it is plain text.

## The watches

A watch is looked at for a second, by someone with their hands full. One set fills it, small, simple and quiet: the owner turned down larger type and more parts, and a page that had lost its dial or its heart line.

**The numbers are a dial,** as on the iPhone's alarm: one soft band, and the numbers roll under it and light up as they pass. It has no rollers, ridges or shading. The white number is the one the crown or the bezel turns.

**The heart is behind the page,** the same line in the same place on a set, a rest and the dimmed screen, out of the dark at the left to now at the right. It's only ever what was measured, and nothing moves when it comes or goes.

**A lit pixel costs battery, and so does a moving one.** The ground is black. Nothing moves without end: a name too long for its line slides past once. Wrist down, thin dim numbers stay where they were with the line alone under them, and nothing counts seconds.

Home is the phone's Today cut to a watch: the body the workout trains, its name, Start. The rest are plain rows.

## Values

Points, for a 390 × 844 screen.

| | Dark | Light |
|---|---|---|
| Stage | `#000000` | `#F2F2F7` |
| Text | `#FFFFFF` | `#131316` |
| Second text | white 62% | `#34343C` 78% |
| Quiet button | white 11% | `#767680` 15% |
| Main button | white to `#F0ECEB`, text `#0B0B0C` | `#26262A` to `#101012`, white text |
| Sheet | `#151517` | `#FFFFFF` |

- **Type:** the hero number up to 220, bold, tight. Today's giant letters up to 150 on one line, 128 on two and 88 on three, set 5% closer, 80% of their size from line to line, from the left side. A second number 80, or 46 when there are two. A tab's headings 28 bold, a name to choose by 40, and a figure in a list 46 or 28. The main button 21 bold. Everything else 17, or 15 where a line is under another, in the two text colours. Numbers are tabular.
- **Shapes:** main button 64 high, 20 from the sides, 40 from the foot, a full pill. Round buttons 64. Sheets 36 at the top corners, menus 28.
- **Time (ms):** a press 140 to 160. A fade 180 to 420. The rep 300 down and 380 up. The glow 700. A sheet 420 on `cubic-bezier(.32, .72, 0, 1)`; everything else eases out on `cubic-bezier(.23, 1, .32, 1)`.
- **Pictures:** rendered by `scripts/one/render.py`, whose `scenes.json` holds the finishes, lights and cameras to start any new scene from, and made into the app's files by `scripts/one/export.py`, or `scripts/one/tabs.py` for the tabs', `scripts/one/close.py` and `close-export.py` for Today's close-ups, `scripts/one/onboarding.py` for protein's and the widgets' and `scripts/one/stage.py` for water's, steps' and weight's. What there's too much of to render, like a scene for every exercise, the phone draws itself with the same lamps, lens and finishes (`src/components/one/studio/`).
- The accent's colours come from `useColors()`, and the pictures are recoloured to the chosen accent when drawn. Never put an accent colour in a picture that can't be recoloured.
- Some accents are two colours. They're seen where there's light: a muscle, a glow or a line is one where it's bright and the other where it's dark. A word, an icon and a tick stay one colour, and the main button stays white. No accent is a grey, which would look like something that isn't lit.

## Before a screen is designed

1. What is the one thing on it?
2. Which real object shows it, and what happens to that object when something changes?
3. What can go?

Then mock-ups on a phone, with real renders and real motion, for the owner to approve. Code comes after that. Screens already in the app are brought up to this one at a time, in the order the owner picks.
