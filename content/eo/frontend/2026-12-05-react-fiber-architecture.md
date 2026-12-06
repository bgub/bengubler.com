---
title: "Kiel funkcias React Fiber"
description: "Konciza superrigardo pri React Fiber: la fazoj de bildigo kaj komito, interrompebla bildigo, lenoj kaj rebazigo de ĝisdatigoj."
date: "2026-12-05"
tags: [frontend, react]
---

Eble vi jam aŭdis homojn paroli pri „React Fiber“. Jen ĝenerala superrigardo pri tio, kion ĝi signifas kaj kiel React efektivigas ĝin interne. (Origine mi verkis ĉi tion kiel parton de la dokumentaro de [Fig](/posts/2026-08-14-introducing-fig-ui-runtime), kiu havas similan arkitekturon.)

Ĝenerale, ĝisdatigo en React trairas tri fazojn: **ekigo**, **bildigo** kaj **komito**. Unue ni parolos pri bildigo kaj komito.

## Bildiga fazo

React spuras komititan generacion de fibroj nomatan `current` kaj konstruas nefinitan laborgeneracion per ligiloj `alternate`. `current` reflektas tion, kio troviĝas en la DOM.

En la **bildiga fazo**, React konstruas la nefinitan laborarbon, trairante ĝin profundunue, vokante komponantajn funkciojn kaj akordigante tion, kion ili redonas. Ĉiu laborunuo nomiĝas **fibro**. Fibroj reprezentas ne nur komponantojn, sed ankaŭ gastigajn nodojn (ekzemple DOM-elementojn), tekston kaj limojn. Senŝanĝaj subarboj povas reuzi siajn komititajn idojn, dum ŝanĝitaj fibroj ricevas flagojn, kiuj priskribas la laboron, kiun la komito devos plenumi.

Kiam komponanto vokas hokon kiel `useState`, React aldonas `Hook` al la ligita listo de tiu komponanta fibro. Ĝi konservas:

- `memoizedState` — la stato kalkulita por ĉi tiu fibra generacio
- `queue.dispatch` — la agordilo, t.e. `setCount` (ĝi neniam ŝanĝiĝas)
- `queue.pending` — ligita listo de stato-ĝisdatigoj laŭ sendordo, ĉiu konservita kiel `{ action, lane }`
- `baseState` + `baseQueue` — la rebaziga registro

Aliro al la valoro de hoko baziĝas tute sur la ordo (jen kial oni ne rajtas voki hokojn kondiĉe).

React ankaŭ aldonas al fibroj flagojn, kiuj donas utilajn informojn por la komita paŝo. Ekzemple, `ChildDeletion` signifas, ke fibro havas idojn atendantajn forigon.

Eble vi scivolas, kio estas `lane`, `baseState` kaj `baseQueue`. Mi klarigos tion poste en ĉi tiu afiŝo!

## Komita fazo

En la **komita fazo**, React sinkrone aplikas tiujn ŝanĝojn al la DOM kaj atribuas al `root.current` la finitan laboron. La antaŭa generacio restas ligita per `alternate` kaj povas esti reuzata en la sekva bildigo. React uzas flagojn agorditajn dum la bildiga fazo por inteligente preterlasi subarbojn.

## Planado

Fiber enkondukas unu ŝlosilan kapablon: interrompeblan bildigon. React povas paŭzigi bildigon kaj daŭrigi ĝin poste, aŭ forlasi ĝin, se alvenas pli grava laboro.

Tio solvas du problemojn, ambaŭ radikantajn en la **eventa buklo** (*event loop*). JavaScript plenumas unu **makrotaskon** samtempe: ordinaran laborpecon, ekzemple klak-traktilon, tempigilon aŭ revokon de la React-planilo. Kiam tio finiĝas, JavaScript plenumas ĉiun vicigitan **mikrotaskon**: malgrandajn sekvajn taskojn, ekzemple promeso-revokojn kaj `queueMicrotask`-revokojn. Nur kiam ambaŭ finiĝis, la retumilo povas pentri, trakti enigon aŭ komenci la sekvan makrotaskon. React enviciigas siajn planilajn makrotaskojn per `MessageChannel` en retumiloj kaj per `setImmediate` en Node.

- **Motivo 1:** La retumilo ne povas pentri nek trakti enigon dum tasko ruliĝas! Do multekosta bildigo igus klavaran enigon, butonajn interagojn ktp. ŝajni ege malrapidaj, kvankam ili devus esti tujaj.
- **Motivo 2:** Kelkaj ĝisdatigoj estas pli valoraj ol aliaj. Se ni havas altprioritatan ĝisdatigon, ni volas forĵeti la laboron pri malpli prioritata ĝisdatigo kaj reludi ĝin poste, por ke la plej gravaj partoj de aplikaĵo restu fulmrapidaj.

Fiber solvas tion jene:

- Planita laboro ricevas cedan buĝeton de 5ms. React prilaboras tiom da fibroj, kiom ĝi povas ene de tiu buĝeto, poste konservas sian pozicion kaj cedas al la retumilo. Alia tasko daŭrigas de tie, kie ĝi haltis. Sinkronaj bildigoj estas la escepto: komencite, ili ne estas tempe tranĉataj.

## Lenoj

Ĉu vi memoras, ke ĉiu hoko havas vicon de objektoj `{ action, lane }`? En React, leno indikas la planan klason kaj prioritaton de ĝisdatigo. Ĝisdatigoj `SyncLane` (ekigitaj de uzanta enigo, ekzemple klakoj) havas prioritaton super ĝisdatigoj `OffscreenLane` (por enhavo, kiun ni preparas, sed kiu ankoraŭ estas kaŝita). Entute ekzistas 31 lenoj, kaj ĉiun reprezentas specifa bitpozicio.

Kiam vi vokas `setState`, React determinas la taŭgan lenon kaj aldonas ĝisdatigon al la vico de la hoko en la koncerna fibro. Ĉiu fibro havas 32-bitan atributon `lanes`, kiu indikas, en kiuj lenoj atendas ĝisdatigoj por tiu fibro. React enmetas la lenon en tiun atributon per OR-operacio, poste iras supren al la radiko kaj same enmetas ĝin en la `childLanes` de ĉiu prapatro.

Ĉiu bildigo elektas aron de lenoj, gvidatan de la plej altprioritata atendanta laboro. Transiraj kaj reprovaj lenoj povas esti traktataj grupe, kaj rilataj lenoj povas esti interplektitaj. Kiam la enigoj de fibro ne ŝanĝiĝis kaj ĝiaj `lanes` ne interkovras kun la bildigataj lenoj, React ne rebildigas ĝin. Se ankaŭ ĝiaj `childLanes` estas puraj, React povas preterlasi la tutan subarbon. React ĝisdatigas la staton de ĉiu hoko, aplikante la atendantajn ĝisdatigojn, kiuj apartenas al tiu lenaro.

## Interrompoj

Kio okazas, se vi estas meze de bildigo de arbo kaj ricevas ĝisdatigon kun pli alta prioritato? React forĵetas la nunan WIP-arbon kaj ekprilaboras la stato-ĝisdatigon kun pli alta prioritato. Tiel ĉio restas rapida.

Interrompo klarigas, kiel ĝisdatigo kun pli alta prioritato povas preterpasi la vicon, sed ĝi kaŭzas problemon pri ordo: bildigo povas preterlasi pli fruan ĝisdatigon kun pli malalta prioritato, dum ĝi aplikas pli malfruan. React konservas `baseState` kaj `baseQueue`, por ke la preterlasitan ĝisdatigon eblu poste reludi sen ŝanĝi la ordon, en kiu la ĝisdatigoj estis senditaj.

Imagu la jenan scenaron:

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

`ExpensiveChart` bildiĝas malrapide. La uzanto alklakas &quot;add ten&quot;, kaj dum React fone bildigas tiun ĝisdatigon, ri alklakas &quot;double&quot;.

React nuligas la multekostan transiran bildigon kaj komencas sinkronan bildigon. Ĝi preterlasas la pli fruan ĝisdatigon `+10`, fiksas `baseState` je `1` kaj aldonas tiun ĝisdatigon al `baseQueue`. Poste ĝi aplikas `c => c * 2`, kio donas `2`. Ĉar pli frua ĝisdatigo estis preterlasita, React ankaŭ aldonas al `baseQueue` klonon de `c => c * 2` sen prioritato, por ke ĝi ruliĝu denove dum la reludado.

React komitas `2`, por ke la klako ŝajnu tuja. Poste la transira bildigo reludas ekde `baseState`: ĝi aplikas `c => c + 10` al `1`, kio donas `11`, kaj poste aplikas la klonitan `c => c * 2`, kio donas `22`. La ĝisdatigoj aperas je malsamaj momentoj, sed la fina rezulto respektas ilian originan sendo-ordon.
