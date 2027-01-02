# Energieprijzen Card

[![Nieuwste versie](https://img.shields.io/github/v/release/ThijsN94/energieprijzen-card?label=versie)](https://github.com/ThijsN94/energieprijzen-card/releases/latest) [![Downloads](https://img.shields.io/github/downloads/ThijsN94/energieprijzen-card/total?label=downloads)](https://github.com/ThijsN94/energieprijzen-card/releases)

Twee kaarten voor Home Assistant, in één installatie:

- **Energieprijzen:** je dynamische stroomprijzen per uur en per kwartier, inclusief wat je krijgt als je teruglevert.
- **Energie-inzichten** (nieuw in 2.0.0): je kosten, stroom, gas, zon, batterij en laadpaal per dag, maand en jaar.

> **Onofficieel.** Dit is een hobbyproject, niet gemaakt door of verbonden aan Zonneplan. Het uiterlijk is geïnspireerd op hun app.

## Energieprijzen

| Per uur | Per kwartier | Donker, met uitgebreide tegels |
|---|---|---|
| ![Per uur](images/uur.png) | ![Per kwartier](images/kwartier.png) | ![Donker](images/donker.png) |

### Wat zit erin

- **Groen:** de prijs die je betaalt, inclusief energiebelasting en btw.
- **Geel:** de terugleverprijs. Uren met zonnebonus zijn donkergeel. Het groene stuk erboven is wat je per kWh bespaart door je zonnestroom zelf te gebruiken.
- Wisselen tussen uur- en kwartierprijzen. Zodra de prijzen van morgen bekend zijn, past de hele periode in beeld.
- De goedkoopste 1, 2, 3, 4 of 6 uur achter elkaar, eventueel klaar vóór een tijd die je zelf kiest.
- Vinger op de grafiek en schuiven om prijzen af te lezen. Het pijltje linksonder toont de afgelopen 22 uur.
- Cirkel met je actuele vermogen en het aandeel groene stroom, die sneller draait als je meer verbruikt.
- Tegels met kosten, verbruik en zonopbrengst van vandaag. Met *Uitgebreide tegels* aan zie je eronder ook de opbouw: verbruik (groen), teruglevering (geel) en zelf gebruikt (blauw).
- Gasverbruik van vandaag en de gasprijs, als je gas hebt bij Zonneplan.
- Hoe vol je thuisbatterij is, of hij laadt of ontlaadt en met hoeveel vermogen.
- Negatieve prijzen, licht en donker thema, telefoon en computer.
- Alles zit in één bestand: er wordt niets van internet geladen.

Deze kaart leest alleen sensoren en schakelt niets.

### Standaard en uitgebreide tegels

![Links de standaard tegels, rechts de uitgebreide tegels](images/tegels.png)

*Uitgebreide tegels* zet je aan in de instellingen van de kaart. Zet daarvoor eerst in Zonneplan ONE de sensoren *Afname vandaag* en *Teruglevering vandaag* (beide in €) aan; die staan standaard uit. De waarden op het plaatje zijn voorbeelden.

## Energie-inzichten

| Kosten | Stroom | Zon | Batterij (donker) |
|---|---|---|---|
| ![Kosten](images/inzichten-kosten.png) | ![Stroom](images/inzichten-stroom.png) | ![Zon](images/inzichten-zon.png) | ![Batterij](images/inzichten-batterij.png) |

*De getallen op de plaatjes zijn verzonnen.*

Je ziet alleen tabbladen waarvoor de integratie gegevens heeft:

- **Kosten:** stroom, teruglevering, energiesturing en gas samen, als staafjes of als cirkels.
- **Stroom:** verbruik, teruglevering en je gemiddelde tarieven.
- **Gas:** verbruik, kosten en gemiddeld tarief.
- **Zon:** opbrengst en zelfverbruik, met knoppen voor live opwek, modus en systeem.
- **Batterij:** percentage en verloop over de dag, opbrengst, en wat er is geladen en ontladen.
- **Laden:** wat je laadpaal heeft geladen, de kosten en de laatste laadsessie.

Veeg over de grafiek, of houd hem ingedrukt, om de waarden te zien. Tik op een staaf om die maand of dag te openen. Veeg naast de grafiek naar links of rechts voor een ander tabblad.

> **Batterij, gas en laadpaal zijn alleen met testgegevens getest**, want die heb ik zelf niet. Klopt er iets niet? [Meld het hier](https://github.com/ThijsN94/energieprijzen-card/issues), liefst met een schermafbeelding.

### Sensoren die je eerst moet aanzetten

De meeste gegevens werken vanzelf. Deze sensoren staan in Zonneplan ONE standaard uit. Je vindt ze bij *Instellingen > Apparaten en diensten > Zonneplan ONE*.

| Voor | Zet aan |
|---|---|
| Energiesturing | *Powerplay totaal*, bij elke zonnepaneelinstallatie |
| Batterij: vermogen en kleuren in de grafiek | *Vermogen* en *Powerplay-scenario* |
| Laadpaal: laadvermogen | *Laadpaalvermogen* |

### Oudere gegevens ophalen

De integratie houdt gegevens bij vanaf het moment dat je hem installeert, plus ongeveer 30 dagen. Met de knop onderaan de kaart haal je oudere stroom, teruglevering, kosten en gas alsnog op. Alleen beheerders zien de knop.

- **Maak eerst een back-up van Home Assistant.** Je statistieken vanaf de gekozen dag worden opnieuw ingevuld.
- Kies als begindatum de start van je contract, of later.
- **Het kan uren duren.** Zonneplan staat maar een beperkt aantal verzoeken toe. De kaart wacht dan en gaat vanzelf verder zolang hij open is, of zodra je hem weer opent.
- Zolang het niet klaar is, kloppen totalen over een langere periode niet, ook niet in het energiedashboard. Tussendoor kunnen je stroomprijzen even niet beschikbaar zijn.
- Oudere zonopbrengst, batterij- en laadgegevens kan de integratie niet ophalen.

## Nodig

- De integratie [Zonneplan ONE](https://github.com/fsaris/home-assistant-zonneplan-one) van fsaris, met een energiecontract bij Zonneplan. Getest met versie 2026.12.2. De gele laag heeft `return_price` in de kwartierforecast nodig; ontbreekt die, dan zie je alleen groen.
- Voor het actuele vermogen in de cirkel een van deze twee:
  - **je eigen P1-meter** in Home Assistant, bijvoorbeeld van HomeWizard: bijna live
  - **de meter van Zonneplan** (Connect): ververst ongeveer elke 5 minuten

  Heb je geen van beide, dan werkt de rest gewoon.

## Installeren

**Via de Marketplace (Home Assistant 2026.11 en nieuwer) of HACS (ouder)**

1. Voeg `https://github.com/ThijsN94/energieprijzen-card` toe als eigen repository, type *Dashboard*.
2. Installeer **Energieprijzen Card**.
3. Ververs je browser, of sluit de app helemaal af en open hem opnieuw.

**Handmatig**

1. Zet `energieprijzen-card.js` in de map `www` van Home Assistant.
2. Voeg bij *Instellingen > Dashboards > Bronnen* `/local/energieprijzen-card.js?v=2.1.0` toe als JavaScript-module. Verhoog het nummer bij elke update.

## Gebruiken

```yaml
type: custom:energieprijzen-card
```

```yaml
type: custom:energie-inzichten-card
```

Dat is meestal genoeg: de kaarten zoeken de standaardsensoren zelf. Voeg je Energieprijzen toe via de kaartkiezer, dan zijn de gevonden sensoren al ingevuld. Het mooist is een weergave van het type *Paneel (één kaart)*, dan gebruikt een kaart de volle breedte.

### Opties van Energieprijzen

Alles is optioneel en ook in te stellen in de visuele editor.

| Optie | Standaard | Uitleg |
|---|---|---|
| `title` | `Energieprijzen` | Titel boven de grafiek |
| `default_mode` | `hour` | `hour` of `quarter`; daarna onthoudt elk apparaat je laatste keuze |
| `decimals` | `2` | Cijfers achter de komma bij prijzen in centen: `0`, `1` of `2` |
| `hour_entity` | `sensor.zonneplan_current_hourly_electricity_tariff` | Uurprijzen, met `forecast`. Staat deze sensor uit, dan berekent de kaart de uren uit de kwartieren |
| `quarter_entity` | `sensor.zonneplan_current_quarter_hourly_electricity_tariff` | Kwartierprijzen, met `forecast` |
| `power_entity` | `sensor.p1_meter_power`, anders de Zonneplan-meter | Vermogen in W of kW, negatief is terugleveren |
| `cost_entity` | `sensor.zonneplan_total_costs_today` | Kosten vandaag |
| `use_cost_entity` | de sensor *Afname vandaag* in € (*Electricity delivery costs today*) | Kosten van je verbruik vandaag. Staat in de integratie standaard uit |
| `return_cost_entity` | de sensor *Teruglevering vandaag* in € (*Electricity production costs today*) | Opbrengst van teruglevering vandaag. Staat in de integratie standaard uit |
| `usage_entity` | `sensor.zonneplan_electricity_consumption_today` | Verbruik vandaag |
| `return_entity` | `sensor.zonneplan_electricity_returned_today` | Teruggeleverd vandaag |
| `return_year_entity` | de sensor *Teruggeleverd dit jaar* van de integratie | Boven 7.500 kWh gaat de zonnebonus uit |
| `solar_entity` | `sensor.zonneplan_yield_today` | Zonopbrengst vandaag |
| `gas_entity` | de sensor *Gasverbruik vandaag* van de integratie | Gasverbruik vandaag in m³ |
| `gas_price_entity` | de sensor *Huidig gastarief* van de integratie | Gasprijs in € per m³ |
| `battery_entity` | de sensor *Percentage* van de Zonneplan-batterij | Lading in %, ook van een ander merk te kiezen |
| `battery_state_entity` | de sensor *Batterijstatus* van de Zonneplan-batterij | Toont of de batterij laadt of ontlaadt |
| `battery_power_entity` | geen | Vermogen van de batterij in W of kW; zelf te kiezen |
| `show_ring` | `true` | Cirkel tonen |
| `show_tiles` | `true` | Tegels tonen |
| `show_split` | `false` | Uitgebreide tegels, met balkje en verdeling. Zet hiervoor eerst `use_cost_entity` en `return_cost_entity` aan in de integratie |
| `show_return` | `true` | Terugleverprijs (geel) tonen |
| `show_bonus` | `true` | Zonnebonus meerekenen in de terugleverprijs |
| `show_bonus_color` | `true` | Uren met zonnebonus donkergeel |
| `show_gas` | `true` | Gas tonen, als je dat hebt |
| `show_battery` | `true` | Batterij tonen, als je die hebt |
| `load_font` | `true` | Meegeleverd lettertype gebruiken; `false` is het lettertype van Home Assistant |

Heten je Zonneplan-sensoren anders, dan herkent de kaart ze aan de integratie. Een P1-meter met een andere naam kies je zelf bij `power_entity`. Sensoren die niet bestaan, worden verborgen. Wil je een onderdeel zelf weglaten, zet de optie dan op `false`, bijvoorbeeld `solar_entity: false`.

### Opties van Energie-inzichten

| Optie | Standaard | Uitleg |
|---|---|---|
| `default_tab` | `cost` | Eerste tabblad: `cost`, `power`, `gas`, `sun`, `bat` of `chg` |
| `default_period` | `day` | Eerste periode: `day`, `month` of `year` |
| `solar_entity` | de sensor *Opbrengst vandaag* van de integratie | Zonopbrengst vandaag, ook van een ander merk te kiezen |
| `battery_entity` | de sensor *Percentage* van de Zonneplan-batterij | Bij een ander merk zie je alleen het percentage en het verloop |
| `show_solar` | `true` | Live opwek, Modus en Systeem tonen |
| `show_control` | `true` | Energiesturing tonen en meetellen |
| `show_gas` | `true` | Tabblad Gas |
| `gas_in_cost` | `true` | Gas meetellen op het tabblad Kosten. Werkt alleen als `show_gas` aanstaat |
| `show_battery` | `true` | Tabblad Batterij |
| `show_charge` | `true` | Tabblad Laden |
| `show_fetch` | `true` | Knop om oudere gegevens op te halen |
| `load_font` | `true` | Meegeleverd lettertype gebruiken |

## Goed om te weten

- **De terugleverprijs is een schatting.** Zonneplan geeft hem niet door; de integratie berekent hem uit de afnameprijs, zonder btw en energiebelasting en overdag inclusief Zonnebonus. Boven 7.500 kWh teruggeleverd in een jaar laat de kaart de bonus weg. Dat kan iets te vroeg zijn, want de sensor telt ook teruglevering mee die voor die grens niet telt. [Zo rekent de integratie](https://github.com/fsaris/home-assistant-zonneplan-one#how-the-return-price-is-estimated).
- **Zelf gebruikt** is opgewekt min teruggeleverd. Met een thuisbatterij klopt die som niet, dus dan laat de kaart het weg.
- **Een min bij de kosten** betekent dat je geld krijgt.
- **Lichtgroen en donkergroen:** een uur is donkergroen als het duurder is dan het gemiddelde van de komende uren. Dat kan iets afwijken van de app.
- **Inzichten, kosten:** de dagkosten komen van Zonneplan. De verdeling over de uren, en de kosten van gas en laden, berekent de kaart zelf uit je verbruik en de prijs. Gas telt alleen mee over de tijd waarvan de gasprijs bewaard is, meestal vanaf de installatie van de integratie. Vaste kosten zitten er niet in.
- **Inzichten, energiesturing:** alleen die van zonnepanelen telt mee, niet die van een batterij of laadpaal.
- **Inzichten, schakelen:** er wordt niets geschakeld. Alleen de knop *Oudere gegevens ophalen* start een actie van de integratie.
- **Lettertype:** [Instrument Sans](https://github.com/Instrument/instrument-sans) zit in de kaarten, onder de [SIL Open Font License](OFL.txt).

Gemaakt met hulp van AI (Claude). Ik gebruik de kaarten zelf en deel ze zoals ze zijn, zonder garantie op ondersteuning.

## Licentie

[MIT](LICENSE). Het meegeleverde lettertype valt onder de [SIL Open Font License](OFL.txt).
