---
title: "Jak funguje React Fiber"
description: "Stručný přehled React Fiber: fáze vykreslování a commit, přerušitelné vykreslování, lanes a rebasing aktualizací."
date: "2026-12-05"
tags: [frontend, react]
---

Možná jste už zaslechli, jak se mluví o „React Fiber“. Tady je obecný přehled toho, co to znamená a jak to React implementuje pod kapotou. (Původně jsem to napsal jako součást dokumentace k [Figu](/posts/2026-08-14-introducing-fig-ui-runtime), který používá podobnou architekturu.)

Zjednodušeně řečeno, aktualizace v Reactu prochází třemi fázemi: **trigger** (spuštění), **vykreslování** (vykreslení) a **commit** (potvrzení). Nejdřív se podíváme na vykreslování a commit.

## Fáze vykreslování

React si udržuje commitnutou generaci fiberů nazvanou `current` a prostřednictvím odkazů `alternate` sestavuje rozpracovanou (work-in-progress) generaci. `current` odpovídá tomu, co je v DOM.

Ve **fázi vykreslování** React sestavuje rozpracovaný strom průchodem do hloubky, přičemž volá funkce komponent a provádí reconciliaci toho, co vrátí. Každá jednotka práce se nazývá **fiber**. Fibery reprezentují komponenty, ale také hostitelské uzly (například DOM elementy), text a hranice (boundaries). Nezměněné podstromy mohou znovu použít své commitnuté potomky, zatímco změněné fibery dostanou příznaky popisující práci, kterou musí commit provést.

Když komponenta zavolá hook jako `useState`, React přidá do spojového seznamu fiberu dané komponenty `Hook`, který uchovává:

- `memoizedState` – stav vypočtený pro tuto generaci fiberu
- `queue.dispatch` – setter, tj. `setCount` (ten se nikdy nemění)
- `queue.pending` – spojový seznam aktualizací stavu v pořadí, v jakém byly odeslány, každá uložená jako `{ action, lane }`
- `baseState` + `baseQueue` – evidence pro rebase

Přístup k hodnotě hooku závisí čistě na pořadí (proto nemůžete volat hooky podmíněně).

React také k fiberům přidává příznaky, které poskytují užitečné informace pro fázi commitu. Například `ChildDeletion` znamená, že fiber má potomky zařazené ke smazání.

Možná vás zajímá, co jsou `lane`, `baseState` a `baseQueue`. K tomu se dostanu později v tomto příspěvku!

## Fáze commitu

Ve **fázi commitu** React synchronně promítne tyto změny do DOM a nastaví `root.current` na dokončenou práci. Předchozí generace zůstává propojená přes `alternate` a další vykreslování ji může znovu využít. Díky příznakům nastaveným ve fázi vykreslování dokáže React chytře přeskakovat celé podstromy.

## Plánování

Fiber přináší jednu klíčovou schopnost: přerušitelné vykreslování. React může vykreslování pozastavit a později v něm pokračovat, nebo ho zahodit, pokud přijde důležitější práce.

To řeší dva problémy, které oba pramení z **event loopu**. JavaScript spouští vždy jen jeden **macrotask**: běžný kus práce, jako je obsluha kliknutí, časovač nebo callback plánovače Reactu. Jakmile skončí, JavaScript spustí všechny čekající **microtasky**: drobné navazující úlohy, jako jsou callbacky promisů a callbacky `queueMicrotask`. Teprve když je obojí hotové, může prohlížeč vykreslit obrazovku, zpracovat vstup nebo spustit další macrotask. React zadává své macrotasky plánovače pomocí `MessageChannel` v prohlížečích a `setImmediate` v Node.

- **Motivace 1:** Prohlížeč nemůže vykreslovat ani zpracovávat vstup, dokud běží nějaký task! Náročné vykreslování by tak způsobilo, že psaní na klávesnici, klikání na tlačítka apod. by se strašně sekalo, přestože by mělo reagovat okamžitě.
- **Motivace 2:** Některé aktualizace jsou cennější než jiné. Pokud máme aktualizaci s vysokou prioritou, chceme zahodit práci na aktualizaci s nižší prioritou a zopakovat ji později, aby nejdůležitější části aplikace zůstaly svižné.

Fiber to řeší takto:

- Naplánovaná práce dostane časový rozpočet 5ms, po jehož vyčerpání musí předat řízení. React zpracuje tolik fiberů, kolik v rámci tohoto rozpočtu stihne, pak si uloží, kde skončil, a předá řízení prohlížeči. Další task pak naváže tam, kde předchozí přestal. Výjimkou jsou synchronní vykreslování: jakmile začnou, nedělí se na časové úseky.

## Lanes

Pamatujete si, že každý hook má frontu objektů `{ action, lane }`? V Reactu lane určuje plánovací třídu a prioritu aktualizace. Aktualizace v `SyncLane` (vyvolané uživatelským vstupem, například kliknutím) mají přednost před aktualizacemi v `OffscreenLane` (týkajícími se obsahu, který připravujeme, ale je zatím skrytý). Celkem existuje 31 lanes a každou z nich reprezentuje konkrétní bitová pozice.

Když zavoláte `setState`, React zjistí příslušnou lane a vloží aktualizaci do fronty hooku na odpovídajícím fiberu. Každý fiber má 32bitovou vlastnost `lanes`, která udává, v kterých lanes na něj čekají aktualizace. React do této vlastnosti přidá lane pomocí bitového OR, poté postupuje směrem ke kořeni a stejně ji přidá do `childLanes` každého předka.

Každé vykreslování vybere sadu lanes, v jejímž čele stojí čekající práce s nejvyšší prioritou. Lanes pro přechody (transitions) a opakované pokusy (retries) se mohou zpracovávat ve skupinách a související lanes mohou být vzájemně provázané (entangled). Pokud se vstupy fiberu nezměnily a jeho `lanes` se nepřekrývají s právě vykreslovanými lanes, React ho znovu nevykresluje. Jsou-li čisté i jeho `childLanes`, React může přeskočit celý podstrom. Stav každého hooku React aktualizuje tak, že aplikuje ty aktualizace z fronty, které spadají do dané sady lanes.

## Přerušení

Co se stane, když jste uprostřed vykreslování stromu a přijde aktualizace s vyšší prioritou? React zahodí aktuální rozpracovaný (WIP) strom a pustí se do aktualizace stavu s vyšší prioritou. Díky tomu všechno zůstává rychlé.

Přerušení vysvětluje, jak může aktualizace s vyšší prioritou předběhnout ostatní, jenže tím vzniká problém s pořadím: vykreslení může přeskočit dřívější aktualizaci s nižší prioritou, a přitom aplikovat pozdější. React si proto uchovává `baseState` a `baseQueue`, aby bylo možné přeskočenou aktualizaci později znovu přehrát, aniž by se změnilo pořadí, v jakém byly aktualizace odeslány.

Představte si následující scénář:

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

Vykreslení `ExpensiveChart` je pomalé. Uživatel klikne na „add ten“, a zatímco React tuto aktualizaci vykresluje na pozadí, klikne na „double“.

React zruší náročné vykreslování přechodu (transition) a spustí synchronní vykreslení. Přeskočí dřívější aktualizaci `+10`, zafixuje `baseState` na hodnotě `1` a tuto aktualizaci přidá do `baseQueue`. Poté aplikuje `c => c * 2`, čímž získá `2`. Protože byla dřívější aktualizace přeskočena, přidá React do `baseQueue` také klon `c => c * 2` s vymazanou prioritou, aby se při opětovném přehrání provedl znovu.

React provede commit hodnoty `2`, takže kliknutí působí okamžitě. Později se vykreslování přechodu přehraje znovu od `baseState`: na `1` aplikuje `c => c + 10`, čímž získá `11`, a pak aplikuje naklonovanou funkci `c => c * 2`, čímž získá `22`. Aktualizace se sice projeví v různých okamžicích, ale konečný výsledek zachovává jejich původní pořadí odeslání.
