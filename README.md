# Energieprijzen Card

[![Nieuwste versie](https://img.shields.io/github/v/release/ThijsN94/energieprijzen-card?label=versie)](https://github.com/ThijsN94/energieprijzen-card/releases/latest) [![Downloads](https://img.shields.io/github/downloads/ThijsN94/energieprijzen-card/total?label=downloads)](https://github.com/ThijsN94/energieprijzen-card/releases)

Kaart voor Home Assistant met je dynamische stroomprijzen per uur en per kwartier, inclusief wat je krijgt als je teruglevert.

> **Onofficieel.** Deze kaart is een hobbyproject, niet gemaakt door of verbonden aan Zonneplan. Het uiterlijk is geïnspireerd op hun app.

| Per uur | Per kwartier | Donker, met uitgebreide tegels |
|---|---|---|
| ![Per uur](images/uur.png) | ![Per kwartier](images/kwartier.png) | ![Donker](images/donker.png) |

## Wat zit erin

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

De kaart leest alleen sensoren en schakelt niets.

### Standaard en uitgebreide tegels

![Links de standaard tegels, rechts de uitgebreide tegels](images/tegels.png)

*Uitgebreide tegels* zet je aan in de instellingen van de kaart. Zet daarvoor eerst in Zonneplan ONE de sensoren *Afname vandaag* en *Teruglevering vandaag* (beide in €) aan; die staan standaard uit. De waarden op het plaatje zijn voorbeelden.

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
2. Voeg bij *Instellingen > Dashboards > Bronnen* `/local/energieprijzen-card.js?v=1.2.0` toe als JavaScript-module. Verhoog het nummer bij elke update.

## Gebruiken

```yaml
type: custom:energieprijzen-card
```

Dat is meestal genoeg: de kaart zoekt de standaardsensoren zelf. Voeg je hem toe via de kaartkiezer, dan zijn de gevonden sensoren al ingevuld. Het mooist is een weergave van het type *Paneel (één kaart)*, dan gebruikt hij de volle breedte.

### Opties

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

## Goed om te weten

- **De terugleverprijs is een schatting.** Zonneplan geeft hem niet door; de integratie berekent hem uit de afnameprijs, zonder btw en energiebelasting en overdag inclusief Zonnebonus. Boven 7.500 kWh teruggeleverd in een jaar laat de kaart de bonus weg. Dat kan iets te vroeg zijn, want de sensor telt ook teruglevering mee die voor die grens niet telt. [Zo rekent de integratie](https://github.com/fsaris/home-assistant-zonneplan-one#how-the-return-price-is-estimated).
- **Zelf gebruikt** is opgewekt min teruggeleverd. Met een thuisbatterij klopt die som niet, dus dan laat de kaart het weg.
- **Een min bij de kosten** betekent dat je geld krijgt.
- **Lichtgroen en donkergroen:** een uur is donkergroen als het duurder is dan het gemiddelde van de komende uren. Dat kan iets afwijken van de app.
- **Lettertype:** [Instrument Sans](https://github.com/Instrument/instrument-sans) zit in de kaart, onder de [SIL Open Font License](OFL.txt).

Gemaakt met hulp van AI (Claude). Ik gebruik de kaart zelf en deel hem zoals hij is, zonder garantie op ondersteuning.

## Licentie

[MIT](LICENSE). Het meegeleverde lettertype valt onder de [SIL Open Font License](OFL.txt).
