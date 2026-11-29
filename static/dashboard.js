
/*
 * ClassSense - Smart Classroom Monitoring System
 * File: static/dashboard.js
 *
 * Displays simulated temperature and humidity readings.
 * Updates the dashboard, graphs and measurement history
 * automatically every 5 seconds.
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

// ======================================
// 2. Create temperature and humidity graphs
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
                        text: "Time"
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


// Initialise graphs when Chart.js is available.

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
// 3. Add a new reading to a graph
// ======================================

function addReadingToChart(chart, time, value) {

    if (!chart) {
        return;
    }

    chart.data.labels.push(time);

    chart.data.datasets[0].data.push(value);

    // Display only the latest 20 readings.
    if (chart.data.labels.length > MAX_READINGS) {
        chart.data.labels.shift();
        chart.data.datasets[0].data.shift();
    }

    chart.update("none");
}

// ======================================
// 4. Update recent measurements table
// ======================================

function addReadingToTable(time, temperature, humidity) {

    if (!readingsTable) {
        return;
    }

    const row = document.createElement("tr");

    const values = [
        time,
        temperature.toFixed(1) + " °C",
        humidity.toFixed(1) + " %"
    ];

    values.forEach(value => {

        const cell = document.createElement("td");

        cell.textContent = value;

        row.appendChild(cell);
    });

    // Newest reading appears first.
    readingsTable.prepend(row);

    // Keep only the latest 20 rows.
    while (readingsTable.rows.length > MAX_READINGS) {
        readingsTable.deleteRow(
            readingsTable.rows.length - 1
        );
    }
}

// ======================================
// 5. Fetch simulated readings from Flask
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

        const currentTime =
            new Date().toLocaleTimeString();

        // Update temperature card.
        if (temperatureElement) {
            temperatureElement.textContent =
                temperature.toFixed(1) + " °C";
        }

        // Update humidity card.
        if (humidityElement) {
            humidityElement.textContent =
                humidity.toFixed(1) + " %";
        }

        // Update sensor status card.
        if (statusElement) {
            statusElement.textContent =
                data.source === "simulation"
                    ? "Simulation Active"
                    : "Sensor Active";
        }

        // Update temperature graph.
        addReadingToChart(
            temperatureChart,
            currentTime,
            temperature
        );

        // Update humidity graph.
        addReadingToChart(
            humidityChart,
            currentTime,
            humidity
        );

        // Update recent measurements table.
        addReadingToTable(
            currentTime,
            temperature,
            humidity
        );

        // Update timestamp.
        if (lastUpdatedElement) {
            lastUpdatedElement.textContent =
                "Last updated: " + currentTime;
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
// 6. Start automatic monitoring
// ======================================

// Set up the graphs.
initialiseCharts();

// Fetch the first sensor reading.
updateDashboard();

// Refresh every 5 seconds.
setInterval(updateDashboard, 5000);
