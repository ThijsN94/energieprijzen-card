# Wijzigingen

## 2.1.0 (2 januari 2027)

**Nieuw in Energie-inzichten**
- Gas telt mee op het tabblad Kosten, met een eigen regel en cirkel. Liever alleen stroom? Zet dan in de instellingen *Gas meetellen bij Kosten* uit.
- Veeg over de grafiek, of houd hem ingedrukt, en je ziet de waarde boven de staaf. Met een muis ga je er gewoon overheen.
- Tik op een staaf om die maand of dag te openen.
- Veeg naast de grafiek naar links of rechts voor een ander tabblad.

**Let op**
- De gaskosten zijn berekend met je verbruik en de gasprijs, en kunnen iets afwijken van de app. Gas van voor de installatie van Zonneplan ONE telt meestal niet mee, omdat de gasprijs toen niet is bewaard. Dat staat dan onder de kaart.
- Gas is alleen met testgegevens getest. Klopt er iets niet, meld het dan op GitHub.

## 2.0.1 (2 januari 2027)

**Opgelost in Energie-inzichten**
- Zolang het ophalen van oudere kosten nog niet klaar was, klopten de kosten van sommige maanden niet en vielen andere maanden weg. Dat is opgelost. Je opgeslagen gegevens waren wel goed.
- Is het ophalen van de kosten gestopt, dan kun je nu ook op een ander apparaat verdergaan waar het gebleven was.

## 2.0.0 (2 januari 2027)

**Nieuw: een tweede kaart, Energie-inzichten**
- Kosten, stroom, gas, zon, batterij en laadpaal per dag, maand en jaar. Je ziet alleen tabbladen waarvoor je gegevens hebt.
- Kosten als staafjes of als cirkels, met teruglevering en energiesturing. Per dag ook verdeeld over de uren.
- Bij Zon staan knoppen met de live opwek, de modus en of het systeem verbonden is.
- Met een knop haal je oudere stroom, teruglevering, kosten en gas op. Maak eerst een back-up. Het kan uren duren, omdat Zonneplan maar een beperkt aantal verzoeken toestaat.

Voeg hem toe via de kaartkiezer (Energie-inzichten) of met `type: custom:energie-inzichten-card`. Je huidige kaart blijft gewoon werken, je hoeft niets aan te passen.

**Let op**
- Batterij, gas en laadpaal zijn alleen met testgegevens getest. Klopt er iets niet, meld het dan op GitHub.
- Voor energiesturing en het vermogen van batterij en laadpaal moet je eerst sensoren aanzetten in Zonneplan ONE. Welke dat zijn, staat in de instellingen van de kaart.

**Opgelost in Energieprijzen**
- Uitgebreide tegels: bij Stroom staat de terugleverprijs nu ook in ct/kWh als je nog maar heel weinig hebt teruggeleverd.

## 1.2.0 (1 januari 2027)

**Nieuw**
- Uitgebreide tegels als extra optie: onder kosten, stroom en zon zie je met een balkje en getallen wat verbruik is, wat teruglevering en welk deel van je zonnestroom je zelf gebruikt. Zet hiervoor *Uitgebreide tegels* aan in de instellingen van de kaart.
- Uren met zonnebonus zijn donkergeel. Dat kan uit, en je kunt de bonus ook helemaal niet meerekenen. Boven 7.500 kWh teruggeleverd in een jaar gaat de bonus vanzelf uit.
- *Klaar vóór*: zoek de goedkoopste uren die klaar zijn vóór een tijd die je zelf kiest, bijvoorbeeld voor de auto of de vaatwasser.
- Batterijvermogen in watt, met een sensor die je zelf kiest.

**Verbeterd**
- Het lettertype zit nu in de kaart. Er wordt niets meer van internet geladen.

Voor de uitgebreide tegels zijn de sensoren *Afname vandaag* en *Teruglevering vandaag* in € nodig (Engels: *Electricity delivery costs today* en *Electricity production costs today*). Die staan in de integratie Zonneplan ONE standaard uit, dus zet ze daar eerst aan.

## 1.1.3 (1 januari 2027)

**Opgelost**
- De weergave per uur (met staafjes) werkt nu ook als de uursensor in de integratie uit staat. De kaart berekent de uurprijzen dan zelf uit de kwartieren.

## 1.1.2 (1 januari 2027)

**Verbeterd**
- Bij heel hoge prijzen (vanaf ongeveer € 2 per kWh) past de schaal zich aan, zodat de lijnen en getallen leesbaar blijven.

**Opgelost**
- De ballonnetjes met de laagste en hoogste prijs vallen niet meer over elkaar of half buiten beeld.
- Vegen over de grafiek werkt nu ook als je vlak boven of op het pijltje begint.

## 1.1.1 (1 januari 2027)

**Verbeterd**
- De gasprijs heeft nu een eigen knopje met een vlammetje, net als in de app. Past het niet naast de titel, dan komen de knopjes eronder.
- In de instellingen staat nu bij gas en batterij wanneer ze zichtbaar zijn, en bij de gasprijs dat leeg normaal is als je geen gas hebt.

## 1.1.0 (1 januari 2027)

**Nieuw**
- Gas: een tegel met je gasverbruik van vandaag en de gasprijs onder de titel. Alleen zichtbaar als je gas hebt; uit te zetten met `show_gas`.
- Batterij: een tegel met hoe vol je thuisbatterij is en of hij laadt of ontlaadt. Alleen zichtbaar als je een batterij hebt; uit te zetten met `show_battery`.

## 1.0.8 (1 januari 2027)

**Verbeterd**
- In het balkje van de goedkoopste uren staat nu een groen streepje voor de prijs die je betaalt, naast het gele voor terugleveren.

**Opgelost**
- Bij kwartierprijzen stond "nu" onder de grafiek bij het begin van het uur. Het staat nu recht onder het rondje, en de uren erachter tellen vanaf dat moment.

## 1.0.7 (1 januari 2027)

**Nieuw**
- Pijltje linksonder om de afgelopen 22 uur te bekijken. Dit vervangt het slepen van de grafiek.
- Instelling `decimals`: kies 0, 1 of 2 decimalen voor prijzen in centen.

**Verbeterd**
- Prijzen aflezen gaat sneller: je schuift meteen met je vinger over de grafiek.

## 1.0.6 (1 januari 2027)

**Verbeterd**
- Zodra de prijzen van morgen bekend zijn, passen vandaag en morgen samen in beeld.

## 1.0.5 (1 januari 2027)

**Nieuw**
- Balkje boven de goedkoopste 1, 2, 3, 4 of 6 uur met de tijden, hoe lang het nog duurt, de gemiddelde prijs en de gemiddelde terugleverprijs.

**Verbeterd**
- Bij een gekozen aantal uren worden de andere uren grijs en zoomt de grafiek uit.

## 1.0.4 (1 januari 2027)

**Nieuw**
- De ring draait sneller als je meer verbruikt. De bliksem knippert in hetzelfde tempo mee.

## 1.0.3 (1 januari 2027)

**Nieuw**
- De meter van Zonneplan wordt automatisch herkend als je geen eigen P1-meter hebt.
- Een vermogenssensor in kW werkt ook.

**Verbeterd**
- Zonneplan-sensoren worden ook gevonden als ze een andere naam hebben.

## 1.0.2 (1 januari 2027)

**Verbeterd**
- Bij het toevoegen van de kaart zijn de gevonden sensoren al ingevuld, met uitleg onder de velden.

**Opgelost**
- Schakelaars in de editor konden uit lijken te staan terwijl ze aan waren.

## 1.0.1 (1 januari 2027)

Eerste openbare versie.
- Stroomprijzen per uur en per kwartier, met de terugleverprijs in geel.
- De goedkoopste 1, 2, 3, 4 of 6 uur achter elkaar.
- Actueel vermogen, aandeel groene stroom, kosten, verbruik en zonopbrengst van vandaag.
- Licht en donker thema, en ondersteuning voor negatieve prijzen.
