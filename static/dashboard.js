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

// Task 7: keep navigation independent of measurement collection.
let activeView = "overview";
let chartSnapshot = null;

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

                selectRoom(room.id);

            }

        });

        container.appendChild(card);

    }

}


// ======================================
// 4.1 Shared room controls and navigation
// ======================================

function syncRoomSelector(rooms) {
    const select = $("room-filter");
    const ordered = [...rooms].sort((a, b) =>
        (a.id === "lab-a" ? -1 : b.id === "lab-a" ? 1 : a.name.localeCompare(b.name))
    );
    const unchanged = select.options.length === ordered.length &&
        ordered.every((room, i) => select.options[i].value === room.id &&
            select.options[i].textContent === room.name);
    if (!unchanged) {
        select.replaceChildren(...ordered.map(room => {
            const option = createElement("option", "", room.name);
            option.value = room.id;
            return option;
        }));
    }
    select.value = selectedRoom;
    select.disabled = false;
}

function destroyTrendCharts() {
    if (temperatureChart) temperatureChart.destroy();
    if (humidityChart) humidityChart.destroy();
    temperatureChart = null;
    humidityChart = null;
}

function clearSelectedRoomData() {
    chartSnapshot = null;
    destroyTrendCharts();
    $("room-detail").hidden = true;
    $("room-cards").replaceChildren();
    $("connection-message").className = "connection-message";
    $("connection-message").textContent = "Loading selected room and source...";
}

function selectRoom(roomId) {
    if (!roomId || selectedRoom === roomId) return;
    selectedRoom = roomId;
    $("room-filter").value = selectedRoom;
    clearSelectedRoomData();
    refreshDashboard();
}

function applyDashboardView() {
    document.querySelectorAll("[data-view]").forEach(panel => {
        panel.hidden = panel.dataset.view !== activeView;
    });
    document.querySelectorAll(".nav-button").forEach(button => {
        const active = button.dataset.target === activeView;
        button.classList.toggle("active", active);
        if (active) button.setAttribute("aria-current", "page");
        else button.removeAttribute("aria-current");
    });
}

function setDashboardView(view) {
    if (!["overview", "trends", "alerts", "statistics", "history"].includes(view)) return;
    if (activeView === view) return;
    activeView = view;
    if (view !== "trends") destroyTrendCharts();
    applyDashboardView();
    // Chart.js needs a visible canvas when it calculates its dimensions.
    if (view === "trends" && chartSnapshot && !$("room-detail").hidden) {
        renderCharts(chartSnapshot.readings, chartSnapshot.thresholds);
    }
    window.scrollTo({ top: 0, behavior: "instant" });
}

function renderViewContext(room, latest) {
    const source = sourceLabel(latest.source);
    document.querySelectorAll(".view-context").forEach(element => {
        element.textContent = `${room.name} · ${source}`;
    });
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
// 6. Advanced environmental graphs
// ======================================

const GRAPH_COLORS = {

    high: "#dc2626",
    low: "#2563eb",
    normal: "#16a34a",
    trend: "#64748b",

    highArea: "rgba(220, 38, 38, 0.09)",
    lowArea: "rgba(37, 99, 235, 0.09)",
    normalArea: "rgba(22, 163, 74, 0.13)"

};


// ======================================
// 6.1 Classify individual measurements
// ======================================

function graphCondition(value, lower, upper) {

    if (value > upper) return "Above threshold";

    if (value < lower) return "Below threshold";

    return "Within range";

}


function graphPointColor(value, lower, upper) {

    if (value > upper) return GRAPH_COLORS.high;

    if (value < lower) return GRAPH_COLORS.low;

    return GRAPH_COLORS.normal;

}


// ======================================
// 6.2 Custom threshold background plugin
// ======================================

function createThresholdPlugin(lower, upper, unit) {

    return {

        id: "classsenseThresholds",

        beforeDraw(chart) {

            const { ctx, chartArea, scales } = chart;

            if (!chartArea || !scales.y) return;

            const { left, right, top, bottom } = chartArea;

            const width = right - left;

            const upperY = scales.y.getPixelForValue(upper);

            const lowerY = scales.y.getPixelForValue(lower);

            ctx.save();

            // Restrict drawing to the graph area.

            ctx.beginPath();

            ctx.rect(
                left,
                top,
                width,
                bottom - top
            );

            ctx.clip();

            // Red area: above upper threshold.

            ctx.fillStyle = GRAPH_COLORS.highArea;

            ctx.fillRect(
                left,
                top,
                width,
                upperY - top
            );

            // Green area: configured range.

            ctx.fillStyle = GRAPH_COLORS.normalArea;

            ctx.fillRect(
                left,
                upperY,
                width,
                lowerY - upperY
            );

            // Blue area: below lower threshold.

            ctx.fillStyle = GRAPH_COLORS.lowArea;

            ctx.fillRect(
                left,
                lowerY,
                width,
                bottom - lowerY
            );

            ctx.restore();

        },


        beforeDatasetsDraw(chart) {

            const { ctx, chartArea, scales } = chart;

            if (!chartArea || !scales.y) return;

            const { left, right, top, bottom } = chartArea;

            const upperY = scales.y.getPixelForValue(upper);

            const lowerY = scales.y.getPixelForValue(lower);

            ctx.save();

            ctx.beginPath();

            ctx.rect(
                left,
                top,
                right - left,
                bottom - top
            );

            ctx.clip();

            function drawThreshold(y, color, label, position) {

                ctx.beginPath();

                ctx.strokeStyle = color;

                ctx.lineWidth = 2;

                ctx.setLineDash([7, 5]);

                ctx.moveTo(left, y);

                ctx.lineTo(right, y);

                ctx.stroke();

                ctx.setLineDash([]);

                ctx.font = "600 11px Arial";

                ctx.textAlign = "right";

                ctx.textBaseline = "middle";

                const labelY = position === "above"

                    ? Math.max(top + 10, y - 12)

                    : Math.min(bottom - 10, y + 12);

                // White background keeps labels readable.

                const textWidth = ctx.measureText(label).width;

                ctx.fillStyle = "rgba(255,255,255,0.85)";

                ctx.fillRect(
                    right - textWidth - 14,
                    labelY - 8,
                    textWidth + 8,
                    16
                );

                ctx.fillStyle = color;

                ctx.fillText(
                    label,
                    right - 10,
                    labelY
                );

            }

            // Upper threshold: red dashed line.

            drawThreshold(

                upperY,

                GRAPH_COLORS.high,

                `Upper threshold: ${upper}${unit}`,

                "above"

            );

            // Lower threshold: blue dashed line.

            drawThreshold(

                lowerY,

                GRAPH_COLORS.low,

                `Lower threshold: ${lower}${unit}`,

                "below"

            );

            // Put the range label on the side with fewer nearby points.
            // The external legend always shows the complete range.
            ctx.font = "600 11px Arial";
            ctx.textBaseline = "middle";
            const rangeLabel = "Configured range";
            const rangeLabelY = (upperY + lowerY) / 2;
            const labelWidth = ctx.measureText(rangeLabel).width + 12;
            const leftX = left + 6;
            const rightX = right - labelWidth - 6;
            const points = chart.getDatasetMeta(0).data;
            const overlaps = x => points.some(point =>
                Number.isFinite(point.x) && Number.isFinite(point.y) &&
                point.x >= x - 9 && point.x <= x + labelWidth + 9 &&
                Math.abs(point.y - rangeLabelY) < 18
            );
            const labelX = !overlaps(rightX) ? rightX :
                !overlaps(leftX) ? leftX : null;

            // If neither side has room, avoid covering the data.
            if (labelX !== null && right - left > labelWidth + 20 &&
                lowerY - upperY >= 22) {
                ctx.fillStyle = "rgba(255,255,255,0.88)";
                ctx.fillRect(labelX, rangeLabelY - 9, labelWidth, 18);
                ctx.fillStyle = "#15803d";
                ctx.textAlign = "center";
                ctx.fillText(rangeLabel, labelX + labelWidth / 2, rangeLabelY);
            }

            ctx.restore();

        },


        afterDatasetsDraw(chart) {

            const dataset = chart.data.datasets[0];

            if (dataset.data.length > 0) return;

            const { ctx, chartArea } = chart;

            if (!chartArea) return;

            ctx.save();

            ctx.font = "600 12px Arial";

            ctx.fillStyle = "#475569";

            ctx.textAlign = "center";

            ctx.textBaseline = "middle";

            ctx.fillText(

                "No measurements available",

                (chartArea.left + chartArea.right) / 2,

                chartArea.top + chartArea.height * 0.22

            );

            ctx.restore();

        }

    };

}


// ======================================
// 6.3 Create accessible graph legends
// ======================================

function renderGraphLegend(canvasId, lower, upper, unit) {

    const canvas = $(canvasId);

    const panel = canvas.closest(".chart-panel");

    let legend = panel.querySelector(".threshold-legend");

    if (!legend) {

        legend = createElement(
            "div",
            "threshold-legend"
        );

        const chartContainer =
            panel.querySelector(".chart-container");

        panel.insertBefore(
            legend,
            chartContainer
        );

    }

    legend.replaceChildren();

    const items = [

        {
            type: "dashed",
            color: GRAPH_COLORS.high,
            text: `Upper threshold: ${upper}${unit}`
        },

        {
            type: "dashed",
            color: GRAPH_COLORS.low,
            text: `Lower threshold: ${lower}${unit}`
        },

        {
            type: "band",
            color: "#bbf7d0",
            text: `Configured range: ${lower}–${upper}${unit}`
        },

        {
            type: "point",
            color: GRAPH_COLORS.high,
            text: "Above threshold"
        },

        {
            type: "point",
            color: GRAPH_COLORS.normal,
            text: "Within range"
        },

        {
            type: "point",
            color: GRAPH_COLORS.low,
            text: "Below threshold"
        },

        {
            type: "line",
            color: GRAPH_COLORS.trend,
            text: "Measurement trend"
        }

    ];

    for (const item of items) {

        const entry = createElement(
            "span",
            "legend-item"
        );

        const swatch = createElement(

            "span",

            `legend-swatch ${item.type}`

        );

        swatch.style.setProperty(
            "--legend-color",
            item.color
        );

        swatch.setAttribute(
            "aria-hidden",
            "true"
        );

        entry.append(

            swatch,

            createElement(
                "span",
                "",
                item.text
            )

        );

        legend.appendChild(entry);

    }

    const gapNote = createElement(
        "span",
        "graph-gap-note",
        "Line breaks indicate gaps of more than 90 seconds between recorded measurements."
    );

    // Self-contained styling: no changes to style.css are needed.
    Object.assign(gapNote.style, {
        flexBasis: "100%",
        paddingTop: "10px",
        borderTop: "1px solid #e2e8f0",
        color: "#64748b",
        fontSize: "11px",
        lineHeight: "1.5"
    });
    legend.appendChild(gapNote);

}


// ======================================
// 6.4 Build the environmental graph
// ======================================

function createTrendChart(

    canvasId,
    readings,
    field,
    label,
    unit,
    lower,
    upper

) {

    const points = readings

        .filter(reading =>

            Number.isFinite(reading[field]) &&

            Number.isFinite(
                new Date(reading.timestamp).getTime()
            )

        )

        .map(reading => ({

            x: new Date(reading.timestamp).getTime(),

            y: reading[field],

            reading: reading

        }));

    const values = points.map(point => point.y);

    // Always include both thresholds on the y-axis.

    const minimum = Math.min(lower, ...values);

    const maximum = Math.max(upper, ...values);

    const padding = Math.max(

        field === "temperature" ? 2 : 5,

        (maximum - minimum) * 0.15

    );

    let axisMin = Math.floor(minimum - padding);

    let axisMax = Math.ceil(maximum + padding);

    // Relative humidity must remain between 0 and 100%.

    if (field === "humidity") {

        axisMin = Math.max(0, axisMin);

        axisMax = Math.min(100, axisMax);

    }

    const start = points.length

        ? points[0].x

        : Date.now() - 60000;

    const end = points.length

        ? points[points.length - 1].x

        : Date.now();

    const timePadding = Math.max(

        10000,

        (end - start) * 0.025

    );

    const pointColors = points.map(point =>

        graphPointColor(point.y, lower, upper)

    );

    renderGraphLegend(
        canvasId,
        lower,
        upper,
        unit
    );

    return new Chart($(canvasId), {

        type: "line",

        plugins: [

            createThresholdPlugin(
                lower,
                upper,
                unit
            )

        ],

        data: {

            datasets: [{

                label: label,

                data: points,

                borderColor: GRAPH_COLORS.trend,

                borderWidth: 2,

                backgroundColor: GRAPH_COLORS.trend,

                pointBackgroundColor: pointColors,

                pointHoverBackgroundColor: pointColors,

                pointBorderColor: "#ffffff",

                pointBorderWidth: 1.5,

                pointRadius: 5,

                pointHoverRadius: 7,

                pointHitRadius: 3,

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

                            : GRAPH_COLORS.trend;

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

                intersect: true

            },

            plugins: {

                legend: {

                    display: false

                },

                tooltip: {

                    displayColors: false,
                    backgroundColor: "rgba(23, 37, 84, 0.95)",
                    titleFont: { size: 12, weight: "bold" },
                    bodyFont: { size: 11 },
                    padding: 8,
                    cornerRadius: 8,
                    bodySpacing: 3,

                    callbacks: {

                        title: items =>

                            formatTimestamp(
                                items[0].parsed.x
                            ),

                        label: context =>

                            `${label}: ${context.parsed.y.toFixed(1)}${unit}`,

                        afterLabel: context => {

                            const value = context.parsed.y;

                            const reading = context.raw.reading;

                            const condition = graphCondition(

                                value,

                                lower,

                                upper

                            );

                            const details = [

                                `Measurement: ${condition}`,

                                `Room status: ${reading.condition}`,

                                `Source: ${sourceLabel(reading.source)}`

                            ];

                            if (value > upper) {

                                details.push(

                                    `Above limit by ${(value - upper).toFixed(1)}${field === "humidity" ? " percentage points" : unit}`

                                );

                            } else if (value < lower) {

                                details.push(

                                    `Below limit by ${(lower - value).toFixed(1)}${field === "humidity" ? " percentage points" : unit}`

                                );

                            }

                            if (reading.thresholds) {

                                const oldLower =
                                    reading.thresholds[`${field}_min`];

                                const oldUpper =
                                    reading.thresholds[`${field}_max`];

                                if (

                                    Number.isFinite(oldLower) &&

                                    Number.isFinite(oldUpper) &&

                                    (oldLower !== lower || oldUpper !== upper)

                                ) {

                                    details.push(

                                        `Original range: ${oldLower}–${oldUpper}${unit}`

                                    );

                                }

                            }

                            return details;

                        }

                    }

                }

            },

            scales: {

                x: {

                    type: "linear",

                    min: start - timePadding,

                    max: end + timePadding,

                    title: {

                        display: true,

                        text: "Date and Time (UK)"

                    },

                    // Evenly spaced clock-time ticks, using the actual UTC
                    // timestamps and UK formatting (no invented samples).
                    afterBuildTicks(scale) {
                        const duration = scale.max - scale.min;
                        const target = scale.chart.width < 480 ? 3 : 5;
                        const intervals = [
                            5000, 10000, 15000, 30000, 60000, 120000,
                            300000, 600000, 900000, 1800000, 3600000,
                            7200000, 14400000, 21600000, 43200000, 86400000
                        ];
                        const required = duration / (target - 1);
                        const step = intervals.find(interval => interval >= required)
                            || Math.ceil(required / 86400000) * 86400000;
                        const firstTick = Math.ceil(scale.min / step) * step;
                        const ticks = [];
                        for (let value = firstTick; value <= scale.max; value += step) {
                            ticks.push({ value });
                        }
                        // Always show a usable axis for small or empty datasets.
                        if (ticks.length < 2) {
                            ticks.splice(0, ticks.length,
                                { value: Math.round(scale.min) },
                                { value: Math.round(scale.max) });
                        }
                        scale.ticks = ticks;
                    },

                    ticks: {
                        autoSkip: false,
                        maxRotation: 0,
                        minRotation: 0,
                        font: { size: 10 },
                        padding: 8,
                        callback: value => [formatDate(value), formatTime(value)]
                    },

                    grid: {

                        color: "rgba(148,163,184,0.15)"

                    }

                },

                y: {

                    min: axisMin,

                    max: axisMax,

                    title: {

                        display: true,

                        text: `${label} (${unit})`

                    },

                    grid: {

                        color: "rgba(148,163,184,0.25)"

                    }

                }

            }

        }

    });

}


// ======================================
// 6.5 Render temperature and humidity
// ======================================

function renderCharts(readings, thresholds) {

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

        thresholds.temperature_min,

        thresholds.temperature_max

    );

    humidityChart = createTrendChart(

        "humidity-chart",

        readings,

        "humidity",

        "Humidity",

        "%",

        thresholds.humidity_min,

        thresholds.humidity_max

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

        syncRoomSelector(rooms);
        renderRoomCards(rooms);
        renderRoomDetails(room, latest);
        renderViewContext(room, latest);

        chartSnapshot = {
            readings: history.readings || [],
            thresholds: room.thresholds
        };

        $("room-detail").hidden = false;
        applyDashboardView();
        renderHistory(chartSnapshot.readings);

        if (activeView === "trends") {
            renderCharts(chartSnapshot.readings, chartSnapshot.thresholds);
        }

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

            clearSelectedRoomData();
            refreshDashboard();

        }
    );

    $("room-filter").addEventListener("change", event => {
        selectRoom(event.target.value);
    });

    document.querySelectorAll(".nav-button").forEach(button => {
        button.addEventListener("click", () => setDashboardView(button.dataset.target));
    });

    applyDashboardView();
    refreshDashboard();

    setInterval(

        refreshDashboard,

        REFRESH_INTERVAL

    );

});