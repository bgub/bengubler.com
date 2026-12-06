---
title: "Ako funguje React Fiber"
description: "Stručný prehľad React Fiber: fázy renderovania a commit, prerušiteľné renderovanie, lanes a rebasing aktualizácií."
date: "2026-12-05"
tags: [frontend, react]
---

Možno ste už počuli o „React Fiber“. Tu je stručný prehľad toho, čo to znamená a ako to React implementuje pod kapotou. (Pôvodne som to napísal ako súčasť dokumentácie k [Fig](/posts/2026-08-14-introducing-fig-ui-runtime), ktorý používa podobnú architektúru.)

Zjednodušene povedané, aktualizácia v Reacte prechádza tromi fázami: **trigger**, **render** a **commit**. Najprv sa pozrieme na fázy renderovania a commit.

## Fáza renderovania

React si udržiava potvrdenú generáciu fiberov nazývanú `current` a cez odkazy `alternate` buduje rozpracovanú (work-in-progress) generáciu. `current` zodpovedá tomu, čo je v DOM.

Vo **fáze renderovania** React buduje rozpracovaný strom prechádzaním do hĺbky, pričom volá funkcie komponentov a zosúlaďuje (reconciluje) to, čo vrátia. Každá jednotka práce sa nazýva **fiber**. Fibery reprezentujú komponenty, ale aj hostiteľské uzly (napríklad DOM elementy), text a hranice (boundaries). Nezmenené podstromy môžu znovu použiť svojich potvrdených potomkov, zatiaľ čo zmenené fibery dostanú príznaky popisujúce prácu, ktorú musí commit vykonať.

Keď komponent zavolá hook, napríklad `useState`, React pridá do spájaného zoznamu fiberu daného komponentu `Hook`, ktorý uchováva:

- `memoizedState` – stav vypočítaný pre túto generáciu fiberu
- `queue.dispatch` – setter, t. j. `setCount` (ten sa nikdy nemení)
- `queue.pending` – spájaný zoznam aktualizácií stavu v poradí, v akom boli odoslané, pričom každá je uložená ako `{ action, lane }`
- `baseState` + `baseQueue` – evidencia pre rebase

Prístup k hodnote hooku závisí výlučne od poradia (preto nemôžete volať hooky podmienene).

React tiež pridáva fiberom príznaky, ktoré poskytujú užitočné informácie pre fázu commitu. Napríklad `ChildDeletion` znamená, že fiber má potomkov určených na odstránenie.

Možno sa pýtate, čo sú `lane`, `baseState` a `baseQueue`. K tomu sa dostanem neskôr v tomto príspevku!

## Fáza commitu

Vo **fáze commitu** React synchrónne aplikuje tieto zmeny na DOM a nastaví `root.current` na dokončenú prácu. Predchádzajúca generácia zostáva prepojená cez `alternate` a nasledujúci render ju môže znovu použiť. Vďaka príznakom nastaveným vo fáze renderovania dokáže inteligentne preskakovať celé podstromy.

## Plánovanie

Fiber prináša jednu kľúčovú schopnosť: prerušiteľné renderovanie. React dokáže renderovanie pozastaviť a neskôr v ňom pokračovať, prípadne ho zahodiť, ak príde dôležitejšia práca.

Rieši to dva problémy, ktoré oba pramenia v **event loope**. JavaScript spúšťa vždy len jednu **makroúlohu**: bežný kus práce, napríklad obsluhu kliknutia, časovač alebo callback plánovača Reactu. Keď skončí, JavaScript spustí všetky čakajúce **mikroúlohy**: malé nadväzujúce úlohy, ako sú callbacky promisov a callbacky `queueMicrotask`. Až keď je hotové oboje, môže prehliadač vykresľovať, spracovať vstup alebo spustiť ďalšiu makroúlohu. React zaraďuje makroúlohy svojho plánovača pomocou `MessageChannel` v prehliadačoch a `setImmediate` v Node.

- **Motivácia 1:** Prehliadač nemôže vykresľovať ani spracúvať vstup, kým beží nejaká úloha! Náročné renderovanie by teda spôsobilo, že písanie na klávesnici, interakcia s tlačidlami a podobne by sa poriadne sekali, hoci by mali reagovať okamžite.
- **Motivácia 2:** Niektoré aktualizácie sú cennejšie než iné. Ak máme aktualizáciu s vysokou prioritou, chceme zahodiť prácu na aktualizácii s nižšou prioritou a zopakovať ju neskôr, aby najdôležitejšie časti aplikácie zostali svižné.

Fiber to rieši takto:

- Naplánovaná práca dostane časový rozpočet 5ms, po ktorom musí uvoľniť vlákno. React v rámci tohto rozpočtu spracuje toľko fiberov, koľko stihne, potom si uloží svoju pozíciu a odovzdá riadenie prehliadaču. Ďalšia úloha pokračuje tam, kde predchádzajúca skončila. Výnimkou sú synchrónne renderovania: keď sa raz začnú, nedelia sa na časové úseky.

## Lanes

Pamätáte si, že každý hook má frontu objektov `{ action, lane }`? V Reacte lane určuje plánovaciu triedu a prioritu aktualizácie. Aktualizácie `SyncLane` (vyvolané používateľským vstupom, napríklad kliknutiami) majú prednosť pred aktualizáciami `OffscreenLane` (pre obsah, ktorý pripravujeme, no je ešte skrytý). Celkovo existuje 31 lanes a každý z nich zodpovedá konkrétnej bitovej pozícii.

Keď zavoláte `setState`, React určí príslušný lane a vloží aktualizáciu do fronty hooku na príslušnom fiberi. Každý fiber má 32-bitovú vlastnosť `lanes`, ktorá udáva, v ktorých lanes čakajú na danom fiberi aktualizácie. React do tejto vlastnosti pridá lane pomocou operácie OR, potom postupuje smerom ku koreňu a rovnako ho cez OR pridá do `childLanes` každého predka.

Každé vykreslenie vyberie množinu lanes, na čele ktorej stojí čakajúca práca s najvyššou prioritou. Lanes pre prechody (transitions) a opakované pokusy (retries) sa môžu spracovávať v skupinách a súvisiace lanes môžu byť navzájom previazané (entangled). Ak sa vstupy fibera nezmenili a jeho `lanes` sa neprekrývajú s práve vykresľovanými lanes, React ho znova nevykreslí. Ak sú čisté aj jeho `childLanes`, React môže preskočiť celý podstrom. Stav každého hooku React aktualizuje tak, že naň aplikuje čakajúce aktualizácie patriace do danej množiny lanes.

## Prerušenia

Čo sa stane, keď ste uprostred renderovania stromu a príde aktualizácia s vyššou prioritou? React zahodí aktuálny rozpracovaný (WIP) strom a pustí sa do aktualizácie stavu s vyššou prioritou. Vďaka tomu všetko zostáva rýchle.

Prerušenie vysvetľuje, ako môže aktualizácia s vyššou prioritou predbehnúť ostatné, no zároveň spôsobuje problém s poradím: renderovanie môže preskočiť skoršiu aktualizáciu s nižšou prioritou a pritom aplikovať neskoršiu. React si preto uchováva `baseState` a `baseQueue`, aby bolo možné preskočenú aktualizáciu neskôr spracovať znova bez toho, aby sa zmenilo poradie, v akom boli aktualizácie odoslané.

Predstavte si nasledujúci scenár:

```tsx
import { useState, startTransition } from "react";

function Counter() {
  const [count, setCount] = useState(1);
  return (
    <>
      <button onClick={() => setCount((c) => c * 2)}>double</button>
      <button onClick={() => startTransition(() => setCount((c) => c + 10))}>
        add ten
      </button>
      <ExpensiveChart count={count} />
    </>
  );
}
```

`ExpensiveChart` sa vykresľuje pomaly. Používateľ klikne na „add ten“ a kým React renderuje túto aktualizáciu na pozadí, klikne na „double“.

React zruší náročné renderovanie prechodu (transition) a spustí synchrónne renderovanie. Preskočí skoršiu aktualizáciu `+10`, zafixuje `baseState` na hodnote `1` a pridá túto aktualizáciu do `baseQueue`. Potom aplikuje `c => c * 2`, čím vznikne `2`. Keďže bola skoršia aktualizácia preskočená, React pridá do `baseQueue` aj klon `c => c * 2` s vymazanou prioritou, aby sa pri opätovnom prehraní spustil znova.

React commitne `2`, takže kliknutie má okamžitú odozvu. Neskôr sa renderovanie prechodu prehrá znova od `baseState`: aplikuje `c => c + 10` na `1`, čím vznikne `11`, a potom aplikuje naklonované `c => c * 2`, čím vznikne `22`. Aktualizácie sa síce zobrazia v rôznom čase, no konečný výsledok zachováva ich pôvodné poradie odoslania.
