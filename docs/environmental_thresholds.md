
# ClassSense - Environmental Threshold Specification

**Project:** ClassSense - Smart Classroom Monitoring System  
**Module:** COMP-766 Smart Systems  
**University:** Leeds Beckett University  
**Version:** 1.0  
**Date:** 1 December 2026  

## 1. Introduction

ClassSense is an Internet of Things (IoT) environmental
monitoring system designed to collect, store, analyse and
visualise temperature and relative humidity measurements
within university learning environments.

The proposed system uses a Raspberry Pi 400, DHT11 sensor,
Flask REST API, SQLite database and web-based dashboard.

The system distinguishes between computer laboratories
and ordinary classrooms, allowing environmental conditions
to be evaluated using room-specific threshold profiles.

Its purpose is to support environmental awareness and
assist university staff in identifying conditions that
may require investigation.

## 2. Environmental Threshold Configuration

The following research-informed monitoring thresholds
have been selected for the ClassSense prototype.

| Parameter | Computer Lab | Ordinary Classroom |
|---|---:|---:|
| Minimum temperature | 19°C | 18°C |
| Maximum temperature | 25°C | 28°C |
| Minimum humidity | 40% RH | 40% RH |
| Maximum humidity | 60% RH | 70% RH |

These thresholds are prototype monitoring limits.
They are not legally certified safety limits.

Both minimum and maximum boundary values are inclusive.

## 3. Research and Technical Justification

### 3.1 Computer Laboratory Temperature

Disci, Lawrence and Sharples (2025) report that
CIBSE Guide A recommends computer-room temperatures
of 19–21°C during winter and 21–25°C during summer.

ClassSense combines these seasonal recommendations
into a fixed monitoring range of 19–25°C.

This is a simplified engineering decision intended
to support year-round prototype monitoring.

Computer laboratories contain electronic equipment
that produces heat during operation. A conservative
upper monitoring threshold provides an opportunity
for staff to investigate excessive room temperatures.

However, exceeding 25°C does not automatically mean
that computer equipment is overheating or unsafe.

For comparison, Dell specifies an operating temperature
range of 10–35°C for the OptiPlex 7090 Small Form Factor.

Manufacturer-specific limits must be verified against
the actual equipment installed in each monitored room.

### 3.2 Ordinary Classroom Temperature

The University of Glasgow Thermal Comfort Policy
identifies an acceptable operating temperature range
of 18–28°C for offices and teaching spaces, with a
narrower target range of 19–21°C.

ClassSense adopts the wider operating range of
18–28°C as its classroom monitoring profile.

This range is used as an environmental monitoring
benchmark rather than an ideal comfort temperature
for every occupant.

The policy belongs to the University of Glasgow
and is not presented as an official Leeds Beckett
University requirement.

### 3.3 Relative Humidity

CIBSE Technical Memorandum 40 provides guidance
on environmental conditions within buildings.

The Schools' Air Quality Monitoring for Health
and Education (SAMHE) initiative reports the
following recommendations from CIBSE TM40:

- 40–60% RH for mechanically ventilated buildings.
- 40–70% RH for other building environments.

ClassSense assumes that the demonstration computer
laboratory is mechanically ventilated and that the
ordinary classroom is naturally ventilated.

Consequently, the computer laboratory uses a humidity
range of 40–60% RH, whereas the ordinary classroom
uses a range of 40–70% RH.

These ventilation assumptions must be verified
before deployment in actual university rooms.

### 3.4 Different Learning Environments

Jowkar et al. (2020) investigated thermal comfort
and adaptive behaviour across different classroom
types in UK higher education environments.

The research supports considering room type and
occupant behaviour when evaluating thermal comfort.

This provides a rationale for the ClassSense
room-specific monitoring architecture.

The research does not directly prescribe the complete
set of thresholds selected for this prototype.

### 3.5 UK Health and Safety Context

The Health and Safety Executive (HSE) identifies
the requirement to maintain reasonable workplace
temperatures.

The associated guidance normally recommends a
minimum indoor working temperature of 16°C, or
13°C where strenuous physical work is undertaken.

There is no universal maximum workplace temperature
specified in UK law.

ClassSense therefore provides decision-support
information rather than regulatory compliance
assessment or safety certification.

## 4. Environmental Warning Logic

ClassSense will implement a rule-based environmental
monitoring engine using the thresholds stored
centrally in the SQLite database.

| Status | Meaning |
|---|---|
| Within Range | All measured values are within their configured limits. |
| Environmental Warning | A valid measurement exceeds a configured limit. |
| Inspection Required | The same limit is breached in three consecutive valid measurements. |
| Data Outdated | No new valid measurement has been received for 180 seconds. |
| Awaiting Data | No valid measurements have been recorded for the room. |

Temperature and humidity breaches will be evaluated
independently for each monitored room.

High and low threshold breaches will also be
tracked separately.

Missing, invalid or excessively delayed measurements
will interrupt consecutive-breach sequences.

Persistent environmental incidents will be recorded
without repeatedly generating duplicate alerts for
the same ongoing condition.

When the affected measurement returns within range,
the incident will be resolved while its historical
record remains available in the database.

An inspection warning will identify the affected
room, environmental parameter, threshold and
recommended investigation.

## 5. Sampling Interval

The proposed measurement interval is 60 seconds.

This interval has been selected as a practical
engineering compromise between monitoring frequency,
network traffic, database growth and dashboard usability.

Temperature and humidity monitoring does not normally
require second-by-second updates for this prototype.

Three consecutive abnormal measurements span
approximately two minutes between the first and
third samples under uninterrupted 60-second sampling.

The sampling interval and persistent-warning rule
are ClassSense design decisions rather than
requirements prescribed by environmental standards.

These decisions will be evaluated during system testing.

## 6. Dashboard Visualisation

The ClassSense web dashboard will provide separate,
selectable monitoring panels for computer laboratories
and ordinary classrooms.

Temperature and humidity graphs will display:

- Red dashed lines for upper thresholds.
- Blue dashed lines for lower thresholds.
- Green shading for the configured monitoring range.
- Light red shading above the upper threshold.
- Light blue shading below the lower threshold.
- Green markers for readings within range.
- Red markers for readings above range.
- Blue markers for readings below range.
- Grey lines connecting historical measurements.
- Clearly labelled colour-coded legends.
- Full date and time information.

Environmental status will also be presented using
text labels and icons so users do not need to
rely on colour alone.

The latest 20 stored measurements will be displayed
in the graphs and recent measurement table.

Historical data will remain available in SQLite
after the dashboard or Flask application is restarted.

The dashboard will additionally display environmental
statistics, including average, minimum and maximum
measurements and the proportion of readings that
fall outside configured thresholds.

## 7. Sensor Accuracy and Limitations

The DHT11 is a low-cost digital temperature and
relative humidity sensor suitable for demonstrating
environmental monitoring in an IoT prototype.

Typical specified measurement tolerances are:

| Measurement | Tolerance |
|---|---:|
| Temperature | ±2°C |
| Relative humidity | ±5 percentage points |

These tolerances must be considered when interpreting
measurements close to configured thresholds.

Repeated abnormal measurements can help reduce
warnings caused by isolated fluctuations.

However, repeated measurements do not eliminate
systematic sensor errors or measurement bias.

The physical sensor should be compared against a
reference thermometer and hygrometer during testing.

ClassSense measures ambient air temperature and
relative humidity. It does not directly measure
radiant temperature, air velocity, carbon dioxide,
occupancy or internal computer component temperatures.

Consequently, it cannot provide a comprehensive
assessment of indoor air quality, thermal comfort
or equipment safety.

## 8. Database and IoT Architecture

The ClassSense architecture is designed around
a central Flask application and SQLite database.

The database contains four primary tables:

- threshold_profiles
- rooms
- readings
- alerts

Environmental thresholds are stored centrally
rather than independently in frontend JavaScript.

The Raspberry Pi will transmit measurements using
an authenticated REST API over HTTPS.

The server will validate incoming measurements,
evaluate the room-specific thresholds and store
measurements and environmental alerts.

The web dashboard will retrieve stored information
through the Flask API.

The intended deployment platform is an OpenStack
cloud virtual machine.

During development, simulated measurements are
used to test the system without physical hardware.

Simulated and hardware measurements must be
clearly distinguished.

One physical DHT11 sensor can independently monitor
only one location at a time. Additional simultaneous
physical room monitoring would require additional
sensor nodes.

## 9. Validation Plan

The following tests will be used to evaluate
the environmental monitoring logic.

| Temperature | Humidity | Computer Lab | Classroom |
|---:|---:|---|---|
| 22°C | 50% | Within Range | Within Range |
| 18.5°C | 50% | Warning | Within Range |
| 26°C | 50% | Warning | Within Range |
| 29°C | 50% | Warning | Warning |
| 22°C | 35% | Warning | Warning |
| 22°C | 65% | Warning | Within Range |
| 22°C | 75% | Warning | Warning |
| 30°C | 80% | Warning | Warning |
| 25°C | 60% | Within Range | Within Range |
| 19°C | 40% | Within Range | Within Range |

Additional testing will evaluate:

- Three consecutive threshold breaches.
- Recovery from abnormal conditions.
- Prevention of duplicate persistent alerts.
- Invalid sensor measurements.
- Missing or outdated sensor data.
- Database persistence after application restart.
- Historical graph recovery after browser refresh.
- Raspberry Pi to cloud API communication.

## 10. Implementation Status

As of 1 December 2026:

- [x] Flask application and simulation prototype.
- [x] SQLite and Flask-SQLAlchemy connection.
- [x] Four database tables created.
- [x] Research-informed threshold profiles configured.
- [x] Room configuration and duplicate prevention tested.
- [ ] Persistent environmental warning engine.
- [ ] Database-connected measurement collection.
- [ ] Multi-room dashboard integration.
- [ ] Colour-coded threshold visualisation.
- [ ] Environmental statistics.
- [ ] Physical sensor integration and validation.
- [ ] OpenStack cloud deployment.

## 11. References

Aosong (n.d.) DHT11 temperature and humidity sensor
technical specifications. Available through LCSC:
https://www.lcsc.com/product-detail/Humidity-Moisture-Sensors_DHT11-Sensors_C117051.html

CIBSE (2020) TM40: Health and wellbeing in building
services. London: Chartered Institution of Building
Services Engineers.
Available at:
https://www.cibse.org/knowledge-research/knowledge-portal/technical-memorandum-40-health-and-wellbeing-in-building-services/

Dell (n.d.) OptiPlex 7090 Small Form Factor Setup
and Specifications: Operating and storage environment.
Available at:
https://www.dell.com/support/manuals/en-is/optiplex-7090-sff/d11_optiplex_7090_sff_ss/operating-and-storage-environment?guid=guid-7bb12409-1249-4edf-b9d1-7cc9178fe2dc&lang=en-us

Disci, Z.N., Lawrence, R. and Sharples, S. (2025)
'Evaluating Thermal Adaptation in Informal UK
University Study Spaces: The Role of Climate
Background in Perceived Comfort', Indoor Air,
2025, article 7858493.
https://doi.org/10.1155/ina/7858493

Health and Safety Executive (n.d.) Temperature
in the workplace: What the law says.
Available at:
https://www.hse.gov.uk/Temperature/employer/the-law.htm

Jowkar, M., Rijal, H.B., Brusey, J., Montazami, A.,
Carlucci, S. and Lansdown, T.C. (2020)
'Comfort temperature and preferred adaptive
behaviour in various classroom types in the
UK higher learning environments',
Energy and Buildings, 211, article 109814.
https://doi.org/10.1016/j.enbuild.2020.109814

SAMHE (n.d.) Monitor LEDs: Temperature and
relative humidity guidance.
Available at:
https://samhe.org.uk/resources/monitor-leds

University of Glasgow (n.d.) Thermal Comfort Policy.
Available at:
https://www.gla.ac.uk/myglasgow/sustainability/energymanagement/thermalcomfort/

Online sources accessed: 1 December 2026.
