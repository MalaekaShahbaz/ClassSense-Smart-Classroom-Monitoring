
/*
 * ClassSense - Smart Classroom Monitoring System
 * File: static/dashboard.js
 *
 * Displays simulated temperature and humidity readings.
 * Updates the dashboard, graphs and measurement history
 * automatically every 60 seconds.
 *
 * Stage 1: Full timestamps and monitoring interval.
 */

// ======================================
// 1. Dashboard elements
// ======================================

const temperatureElement =
    document.getElementById("temperature");

const humidityElement =
    document.getElementById("humidity");

const statusElement =
    document.getElementById("sensor-status");

const lastUpdatedElement =
    document.getElementById("last-updated");

const readingsTable =
    document.getElementById("readings-table");

const MAX_READINGS = 20;

// Monitoring interval: 60 seconds
const UPDATE_INTERVAL = 60000;


// ======================================
// 2. Format date and time
// ======================================

function formatFullDateTime(date) {
    return date.toLocaleString("en-GB", {
        weekday: "long",
        day: "2-digit",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false
    });
}

function formatChartDateTime(date) {
    return date.toLocaleString("en-GB", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false
    });
}


// ======================================
// 3. Create temperature and humidity graphs
// ======================================

let temperatureChart = null;
let humidityChart = null;

function createChart(canvasId, label, colour, unit) {

    const canvas = document.getElementById(canvasId);

    if (!canvas || typeof Chart === "undefined") {
        console.error(
            "Chart unavailable:",
            canvasId,
            "Check that Chart.js is loaded."
        );
        return null;
    }

    return new Chart(canvas, {
        type: "line",

        data: {
            labels: [],

            datasets: [{
                label: label,
                data: [],
                borderColor: colour,
                backgroundColor: colour,
                borderWidth: 2,
                tension: 0.3,
                fill: false,
                pointRadius: 3,
                pointHoverRadius: 5
            }]
        },

        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,

            plugins: {
                legend: {
                    display: true,
                    position: "top"
                }
            },

            scales: {
                x: {
                    title: {
                        display: true,
                        text: "Date and Time"
                    },

                    ticks: {
                        maxTicksLimit: 5,
                        maxRotation: 0,
                        autoSkip: true
                    }
                },

                y: {
                    title: {
                        display: true,
                        text: unit
                    }
                }
            }
        }
    });
}


// Initialise graphs
function initialiseCharts() {

    if (typeof Chart === "undefined") {
        console.warn(
            "Chart.js is not loaded. " +
            "The cards and history will still update."
        );
        return;
    }

    temperatureChart = createChart(
        "temperatureChart",
        "Temperature",
        "#ef4444",
        "Temperature (°C)"
    );

    humidityChart = createChart(
        "humidityChart",
        "Humidity",
        "#3b82f6",
        "Humidity (%)"
    );
}


// ======================================
// 4. Add new readings to graphs
// ======================================

function addReadingToChart(chart, dateTime, value) {

    if (!chart) {
        return;
    }

    chart.data.labels.push(dateTime);
    chart.data.datasets[0].data.push(value);

    if (chart.data.labels.length > MAX_READINGS) {
        chart.data.labels.shift();
        chart.data.datasets[0].data.shift();
    }

    chart.update("none");
}


// ======================================
// 5. Update recent measurements table
// ======================================

function addReadingToTable(dateTime, temperature, humidity) {

    if (!readingsTable) {
        return;
    }

    const row = document.createElement("tr");

    const values = [
        dateTime,
        temperature.toFixed(1) + " °C",
        humidity.toFixed(1) + " %"
    ];

    values.forEach(value => {
        const cell = document.createElement("td");

        cell.textContent = value;
        row.appendChild(cell);
    });

    readingsTable.prepend(row);

    while (readingsTable.rows.length > MAX_READINGS) {
        readingsTable.deleteRow(
            readingsTable.rows.length - 1
        );
    }
}


// ======================================
// 6. Fetch simulated readings from Flask
// ======================================

let requestInProgress = false;

async function updateDashboard() {

    if (requestInProgress) {
        return;
    }

    requestInProgress = true;

    try {

        const response = await fetch("/api/readings", {
            cache: "no-store"
        });

        if (!response.ok) {
            throw new Error(
                "Sensor API returned HTTP " + response.status
            );
        }

        const data = await response.json();

        const temperature = Number(data.temperature);
        const humidity = Number(data.humidity);

        if (
            !Number.isFinite(temperature) ||
            !Number.isFinite(humidity)
        ) {
            throw new Error("Invalid sensor values received");
        }

        // Current browser date and time
        const now = new Date();

        const fullDateTime = formatFullDateTime(now);
        const chartDateTime = formatChartDateTime(now);


        // Update temperature card
        if (temperatureElement) {
            temperatureElement.textContent =
                temperature.toFixed(1) + " °C";
        }

        // Update humidity card
        if (humidityElement) {
            humidityElement.textContent =
                humidity.toFixed(1) + " %";
        }

        // Update sensor connection status
        if (statusElement) {
            statusElement.textContent =
                data.source === "simulation"
                    ? "Simulation Active"
                    : "Sensor Active";
        }

        // Update temperature graph
        addReadingToChart(
            temperatureChart,
            chartDateTime,
            temperature
        );

        // Update humidity graph
        addReadingToChart(
            humidityChart,
            chartDateTime,
            humidity
        );

        // Update recent measurements table
        addReadingToTable(
            fullDateTime,
            temperature,
            humidity
        );

        // Update last refreshed timestamp
        if (lastUpdatedElement) {
            lastUpdatedElement.textContent =
                "Last updated: " + fullDateTime;
        }

    } catch (error) {

        console.error("ClassSense error:", error);

        if (statusElement) {
            statusElement.textContent =
                "Connection Error";
        }

        if (lastUpdatedElement) {
            lastUpdatedElement.textContent =
                "Unable to retrieve latest reading.";
        }

    } finally {
        requestInProgress = false;
    }
}


// ======================================
// 7. Start automatic monitoring
// ======================================

// Initialise graphs
initialiseCharts();

// Fetch first reading immediately
updateDashboard();

// Refresh every 60 seconds
setInterval(updateDashboard, UPDATE_INTERVAL);
