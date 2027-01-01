# Energieprijzen Card

[![Nieuwste versie](https://img.shields.io/github/v/release/ThijsN94/energieprijzen-card?label=versie)](https://github.com/ThijsN94/energieprijzen-card/releases/latest) [![Downloads](https://img.shields.io/github/downloads/ThijsN94/energieprijzen-card/total?label=downloads)](https://github.com/ThijsN94/energieprijzen-card/releases)

Kaart voor Home Assistant met je dynamische stroomprijzen per uur en per kwartier, inclusief wat je krijgt als je teruglevert.

> **Onofficieel.** Deze kaart is een hobbyproject, niet gemaakt door of verbonden aan Zonneplan. Het uiterlijk is geïnspireerd op hun app.

| Per uur | Per kwartier | Donker thema |
|---|---|---|
| ![Per uur](images/uur.png) | ![Per kwartier](images/kwartier.png) | ![Donker](images/donker.png) |

## Wat zit erin

- **Groen:** de prijs die je betaalt, inclusief energiebelasting en btw.
- **Geel:** de terugleverprijs. Het groene stuk erboven is wat je per kWh bespaart door je zonnestroom zelf te gebruiken.
- Wisselen tussen uur- en kwartierprijzen. Zodra de prijzen van morgen bekend zijn, past de hele periode in beeld.
- De goedkoopste 1, 2, 3, 4 of 6 uur achter elkaar.
- Vinger op de grafiek en schuiven om prijzen af te lezen. Het pijltje linksonder toont de afgelopen 22 uur.
- Cirkel met je actuele vermogen en het aandeel groene stroom, die sneller draait als je meer verbruikt, en tegels met kosten, verbruik en zonopbrengst van vandaag.
- Gasverbruik van vandaag en de gasprijs, als je gas hebt bij Zonneplan.
- Hoe vol je thuisbatterij is en of hij laadt of ontlaadt.
- Negatieve prijzen, licht en donker thema, telefoon en computer.

De kaart leest alleen sensoren en schakelt niets.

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
2. Voeg bij *Instellingen > Dashboards > Bronnen* `/local/energieprijzen-card.js?v=1.1.3` toe als JavaScript-module. Verhoog het nummer bij elke update.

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
| `usage_entity` | `sensor.zonneplan_electricity_consumption_today` | Verbruik vandaag |
| `solar_entity` | `sensor.zonneplan_yield_today` | Zonopbrengst vandaag |
| `gas_entity` | de sensor *Gasverbruik vandaag* van de integratie | Gasverbruik vandaag in m³ |
| `gas_price_entity` | de sensor *Huidig gastarief* van de integratie | Gasprijs in € per m³ |
| `battery_entity` | de sensor *Percentage* van de Zonneplan-batterij | Lading in %, ook van een ander merk te kiezen |
| `battery_state_entity` | de sensor *Batterijstatus* van de Zonneplan-batterij | Toont of de batterij laadt of ontlaadt |
| `show_ring` | `true` | Cirkel tonen |
| `show_tiles` | `true` | Tegels tonen |
| `show_return` | `true` | Terugleverprijs (geel) tonen |
| `show_gas` | `true` | Gas tonen, als je dat hebt |
| `show_battery` | `true` | Batterij tonen, als je die hebt |
| `load_font` | `true` | Lettertype van internet laden |

Heten je Zonneplan-sensoren anders, dan herkent de kaart ze aan de integratie. Een P1-meter met een andere naam kies je zelf bij `power_entity`. Sensoren die niet bestaan, worden verborgen. Wil je een onderdeel zelf weglaten, zet de optie dan op `false`, bijvoorbeeld `solar_entity: false`.

## Goed om te weten

- **De terugleverprijs is een schatting.** Zonneplan geeft hem niet door; de integratie berekent hem uit de afnameprijs, zonder btw en energiebelasting en overdag inclusief Zonnebonus. De grens van 7.500 kWh per jaar telt niet mee. [Zo rekent de integratie](https://github.com/fsaris/home-assistant-zonneplan-one#how-the-return-price-is-estimated).
- **Lichtgroen en donkergroen:** een uur is donkergroen als het duurder is dan het gemiddelde van de komende uren. Dat kan iets afwijken van de app.
- **Lettertype:** [Instrument Sans](https://github.com/Instrument/instrument-sans) (SIL Open Font License) wordt geladen via jsDelivr. Zet `load_font: false` als je dat niet wilt; dan gebruikt de kaart het lettertype van Home Assistant.

Gemaakt met hulp van AI (Claude). Ik gebruik de kaart zelf en deel hem zoals hij is, zonder garantie op ondersteuning.

## Licentie

[MIT](LICENSE)
