
/*
 * ClassSense - Smart Classroom Monitoring System
 * File: static/dashboard.js
 *
 * Displays simulated temperature and humidity readings.
 * Updates dashboard cards, graphs and measurement history
 * every 60 seconds.
 *
 * Includes formatted timestamps and environmental
 * condition indicators.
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
// 2. Date and time formatting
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

function formatTableDate(date) {
    return date.toLocaleDateString("en-GB", {
        weekday: "short",
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
}

function formatTableTime(date) {
    return date.toLocaleTimeString("en-GB", {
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

function addReadingToTable(date, temperature, humidity) {

    if (!readingsTable) {
        return;
    }

    const formattedDate = formatTableDate(date);
    const formattedTime = formatTableTime(date);

    // Provisional environmental thresholds
    // These are demonstration limits, not certified
    // classroom safety standards.
    const temperatureNormal =
        temperature >= 18 && temperature <= 27;

    const humidityNormal =
        humidity >= 30 && humidity <= 70;

    const normal =
        temperatureNormal && humidityNormal;

    // Create a new table row
    const row = document.createElement("tr");

    // Add the four measurement columns
    const values = [
        formattedDate,
        formattedTime,
        temperature.toFixed(1),
        humidity.toFixed(1)
    ];

    values.forEach(value => {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.appendChild(cell);
    });

    // Add the environmental condition column
    const conditionCell = document.createElement("td");
    const conditionLabel = document.createElement("span");

    conditionLabel.className = normal
        ? "condition condition-normal"
        : "condition condition-abnormal";

    if (normal) {
        conditionLabel.textContent = "Normal";
    } else if (!temperatureNormal && !humidityNormal) {
        conditionLabel.textContent =
            "Temp & Humidity Alert";
    } else if (!temperatureNormal) {
        conditionLabel.textContent =
            "Temperature Alert";
    } else {
        conditionLabel.textContent =
            "Humidity Alert";
    }

    conditionCell.appendChild(conditionLabel);
    row.appendChild(conditionCell);

    // Insert newest reading first
    readingsTable.prepend(row);

    // Keep only the latest 20 readings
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

        // Browser date and time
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
            now,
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

// Fetch the first reading immediately
updateDashboard();

// Refresh every 60 seconds
setInterval(updateDashboard, UPDATE_INTERVAL);
