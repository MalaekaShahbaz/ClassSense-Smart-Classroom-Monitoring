
/*
    ClassSense - Smart Classroom Monitoring System

    Connects the dashboard to the Flask REST API.

    Features:
    - Interactive room selection
    - Room-specific environmental thresholds
    - Backend-generated environmental assessments
    - Persistent measurement history
    - Automatic 60-second refresh
    - Simulation and hardware source filtering
*/

"use strict";


// ======================================
// 1. Dashboard configuration
// ======================================

const REFRESH_INTERVAL = 60000;
const MAX_READINGS = 20;
const MAX_SAMPLE_GAP = 90000;

let selectedRoom = "lab-a";

let temperatureChart = null;
let humidityChart = null;

let requestVersion = 0;

const $ = (id) => document.getElementById(id);

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
});

const timeFormatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
});


// ======================================
// 2. Formatting helpers
// ======================================

function formatDate(timestamp) {

    if (!timestamp) return "--";

    return dateFormatter.format(new Date(timestamp));

}

function formatTime(timestamp) {

    if (!timestamp) return "--";

    return timeFormatter.format(new Date(timestamp));

}

function formatTimestamp(timestamp) {

    if (!timestamp) return "No measurements recorded";

    return `${formatDate(timestamp)} at ${formatTime(timestamp)}`;

}

function formatValue(value, unit = "") {

    if (value === null || value === undefined) {

        return "--";

    }

    return `${Number(value).toFixed(1)}${unit}`;

}

function sourceLabel(source) {

    if (source === "simulation") {

        return "Simulation";

    }

    if (source === "hardware") {

        return "Physical Sensor";

    }

    return "Awaiting Data";

}

function statusClass(condition) {

    switch (condition) {

        case "Within Range":
            return "normal";

        case "Environmental Warning":
            return "warning";

        case "Inspection Required":
            return "critical";

        default:
            return "unknown";

    }

}

function createElement(tag, className, text) {

    const element = document.createElement(tag);

    if (className) {

        element.className = className;

    }

    if (text !== undefined) {

        element.textContent = text;

    }

    return element;

}


// ======================================
// 3. Retrieve data from Flask API
// ======================================

async function fetchData(url) {

    const response = await fetch(url, {
        cache: "no-store"
    });

    if (!response.ok) {

        throw new Error(
            `API request failed: HTTP ${response.status}`
        );

    }

    return response.json();

}

function roomQuery(roomId, source) {

    const params = new URLSearchParams({
        room_id: roomId
    });

    if (source) {

        params.set("source", source);

    }

    return params.toString();

}


// ======================================
// 4. Display monitored room cards
// ======================================

function renderRoomCards(rooms) {

    const container = $("room-cards");

    container.replaceChildren();

    const orderedRooms = [...rooms].sort((a, b) => {

        if (a.id === "lab-a") return -1;
        if (b.id === "lab-a") return 1;

        return a.name.localeCompare(b.name);

    });

    for (const room of orderedRooms) {

        const latest = room.latest || {};

        const condition =
            latest.condition || "Awaiting Data";

        const card = createElement(
            "button",
            "room-card"
        );

        card.type = "button";

        const isSelected = room.id === selectedRoom;

        card.classList.toggle(
            "selected",
            isSelected
        );

        card.setAttribute(
            "aria-pressed",
            String(isSelected)
        );

        card.append(

            createElement(
                "span",
                "room-name",
                room.name
            ),

            createElement(
                "span",
                "room-temperature",
                formatValue(latest.temperature, "°C")
            ),

            createElement(
                "span",
                "room-humidity",
                `Humidity: ${formatValue(latest.humidity, "%")}`
            ),

            createElement(
                "span",
                `status-badge ${statusClass(condition)}`,
                condition
            ),

            createElement(
                "span",
                "room-meta",
                sourceLabel(latest.source)
            ),

            createElement(
                "span",
                "room-meta",
                formatTimestamp(latest.timestamp)
            ),

            createElement(
                "span",
                "room-selection",
                isSelected
                    ? "Selected room"
                    : "View room details"
            )

        );

        card.addEventListener("click", () => {

            if (selectedRoom !== room.id) {

                selectedRoom = room.id;

                $("room-detail").hidden = true;

                refreshDashboard();

            }

        });

        container.appendChild(card);

    }

}


// ======================================
// 5. Display selected room measurements
// ======================================

function measurementClass(value, minimum, maximum) {

    if (value === null || value === undefined) {

        return "";

    }

    if (value > maximum) return "high";

    if (value < minimum) return "low";

    return "normal";

}

function renderRoomDetails(room, latest) {

    const thresholds = room.thresholds;

    const assessment = latest.assessment || {};

    const condition =
        latest.condition || "Awaiting Data";

    $("selected-room-name").textContent =
        `${room.name} — Room Details`;

    $("profile-name").textContent =
        thresholds.name || "Environmental Profile";

    $("selected-source").textContent =
        sourceLabel(latest.source);

    $("temperature-value").textContent =
        formatValue(latest.temperature, "°C");

    $("humidity-value").textContent =
        formatValue(latest.humidity, "%");

    $("temperature-range").textContent =
        `Configured range: ${thresholds.temperature_min}–${thresholds.temperature_max}°C`;

    $("humidity-range").textContent =
        `Configured range: ${thresholds.humidity_min}–${thresholds.humidity_max}%`;

    $("temperature-value").className =
        "metric-value";

    $("humidity-value").className =
        "metric-value";

    if (latest.status === "active") {

        const readingThresholds =
            latest.thresholds || thresholds;

        $("temperature-value").className =
            `metric-value ${measurementClass(
                latest.temperature,
                readingThresholds.temperature_min,
                readingThresholds.temperature_max
            )}`;

        $("humidity-value").className =
            `metric-value ${measurementClass(
                latest.humidity,
                readingThresholds.humidity_min,
                readingThresholds.humidity_max
            )}`;

    }

    if (condition === "Data Outdated") {

        $("sensor-status").textContent =
            "Data Outdated";

    } else if (!latest.timestamp) {

        $("sensor-status").textContent =
            "Awaiting Data";

    } else {

        $("sensor-status").textContent =
            `${sourceLabel(latest.source)} Active`;

    }

    $("last-reading-time").textContent =
        `Last reading: ${formatTimestamp(latest.timestamp)}`;

    $("assessment-panel").className =
        `assessment-panel ${statusClass(condition)}`;

    $("environmental-condition").textContent =
        condition;

    $("assessment-message").textContent =
        assessment.message ||
        "Environmental assessment unavailable.";

    $("recommended-action").textContent =
        assessment.recommended_action ||
        "Check monitoring data.";

}


// ======================================
// 6. Create environmental graphs
// ======================================

function createTrendChart(canvasId, readings, field,
                          label, unit, color) {

    const points = readings.map(reading => ({

        x: new Date(reading.timestamp).getTime(),

        y: reading[field]

    }));

    const start = points.length
        ? points[0].x
        : Date.now() - 60000;

    const end = points.length
        ? points[points.length - 1].x
        : Date.now();

    return new Chart($(canvasId), {

        type: "line",

        data: {

            datasets: [{

                label: label,

                data: points,

                borderColor: color,

                backgroundColor: color,

                pointRadius: 4,

                pointHoverRadius: 7,

                borderWidth: 2,

                tension: 0,

                fill: false,

                spanGaps: false,

                segment: {

                    borderColor: context => {

                        const gap =
                            context.p1.parsed.x -
                            context.p0.parsed.x;

                        return gap > MAX_SAMPLE_GAP
                            ? "transparent"
                            : color;

                    }

                }

            }]

        },

        options: {

            responsive: true,

            maintainAspectRatio: false,

            animation: false,

            interaction: {
                mode: "nearest",
                intersect: false
            },

            plugins: {

                legend: {

                    display: true,

                    position: "top"

                },

                tooltip: {

                    callbacks: {

                        title: items => {

                            return formatTimestamp(
                                items[0].parsed.x
                            );

                        },

                        label: context => {

                            return `${label}: ${context.parsed.y.toFixed(1)}${unit}`;

                        },

                        afterLabel: context => {

                            const reading =
                                readings[context.dataIndex];

                            return reading.condition;

                        }

                    }

                }

            },

            scales: {

                x: {

                    type: "linear",

                    min: start === end
                        ? start - 60000
                        : start,

                    max: start === end
                        ? end + 60000
                        : end,

                    title: {

                        display: true,

                        text: "Date and Time (UK)"

                    },

                    ticks: {

                        maxTicksLimit: 6,

                        maxRotation: 0,

                        callback: value => [

                            formatDate(value),

                            formatTime(value)

                        ]

                    }

                },

                y: {

                    title: {

                        display: true,

                        text: `${label} (${unit})`

                    }

                }

            }

        }

    });

}

function renderCharts(readings) {

    if (temperatureChart) {

        temperatureChart.destroy();

    }

    if (humidityChart) {

        humidityChart.destroy();

    }

    temperatureChart = createTrendChart(

        "temperature-chart",

        readings,

        "temperature",

        "Temperature",

        "°C",

        "#172554"

    );

    humidityChart = createTrendChart(

        "humidity-chart",

        readings,

        "humidity",

        "Humidity",

        "%",

        "#0891b2"

    );

}


// ======================================
// 7. Display stored measurement history
// ======================================

function renderHistory(readings) {

    const tbody = $("history-body");

    tbody.replaceChildren();

    $("history-count").textContent =
        `Showing ${readings.length} stored measurements`;

    if (readings.length === 0) {

        const row = document.createElement("tr");

        const cell = createElement(
            "td",
            "",
            "No measurements available for this room and source."
        );

        cell.colSpan = 6;

        row.appendChild(cell);

        tbody.appendChild(row);

        return;

    }

    // API returns oldest first.
    // Display newest first in the table.

    const newestFirst = [...readings].reverse();

    for (const reading of newestFirst) {

        const row = document.createElement("tr");

        row.append(

            createElement(
                "td", "",
                formatDate(reading.timestamp)
            ),

            createElement(
                "td", "",
                formatTime(reading.timestamp)
            ),

            createElement(
                "td", "",
                formatValue(reading.temperature)
            ),

            createElement(
                "td", "",
                formatValue(reading.humidity)
            )

        );

        const conditionCell =
            document.createElement("td");

        conditionCell.appendChild(

            createElement(

                "span",

                `status-badge ${statusClass(reading.condition)}`,

                reading.condition

            )

        );

        row.appendChild(conditionCell);

        row.appendChild(

            createElement(
                "td", "",
                sourceLabel(reading.source)
            )

        );

        tbody.appendChild(row);

    }

}


// ======================================
// 8. Refresh the complete dashboard
// ======================================

async function refreshDashboard() {

    const currentRequest = ++requestVersion;

    const sourceFilter =
        $("source-filter").value;

    try {

        const roomsUrl = sourceFilter

            ? `/api/rooms?source=${encodeURIComponent(sourceFilter)}`

            : "/api/rooms";

        const roomData = await fetchData(roomsUrl);

        if (currentRequest !== requestVersion) {

            return;

        }

        const rooms = roomData.rooms || [];

        if (!rooms.length) {

            throw new Error(
                "No monitored rooms configured."
            );

        }

        let room = rooms.find(
            item => item.id === selectedRoom
        );

        if (!room) {

            room = rooms[0];

            selectedRoom = room.id;

        }

        // Keep history and latest measurements
        // on the same data source.

        const source =
            sourceFilter ||
            room.latest?.source ||
            "";

        const query = roomQuery(
            selectedRoom,
            source
        );

        const [latest, history] = await Promise.all([

            fetchData(`/api/readings?${query}`),

            fetchData(
                `/api/history?${query}&limit=${MAX_READINGS}`
            )

        ]);

        if (currentRequest !== requestVersion) {

            return;

        }

        // Use the selected room's latest response
        // for consistent room card information.

        room.latest = latest;

        renderRoomCards(rooms);

        renderRoomDetails(room, latest);

        $("room-detail").hidden = false;

        renderCharts(history.readings || []);

        renderHistory(history.readings || []);

        $("connection-message").className =
            "connection-message";

        $("connection-message").textContent =
            "Connected to ClassSense REST API";

        $("last-refresh").textContent =
            `Dashboard last refreshed: ${formatTimestamp(Date.now())}`;

    } catch (error) {

        if (currentRequest !== requestVersion) {

            return;

        }

        console.error(error);

        $("connection-message").className =
            "connection-message error";

        $("connection-message").textContent =
            "Dashboard update failed. Displayed data may be outdated. Check Flask and refresh.";

    }

}


// ======================================
// 9. Initialise dashboard
// ======================================

document.addEventListener("DOMContentLoaded", () => {

    $("refresh-button").addEventListener(
        "click",
        refreshDashboard
    );

    $("source-filter").addEventListener(
        "change",
        () => {

            $("room-detail").hidden = true;

            refreshDashboard();

        }
    );

    refreshDashboard();

    setInterval(

        refreshDashboard,

        REFRESH_INTERVAL

    );

});
