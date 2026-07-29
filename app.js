const CSV_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vQRoWAODX43j9RiyLDoDtZu_eKQNG1Qp1836GYmPgP3s5FH-WV4umm1UC5QGEvrcuBwrCVldRXjSotp/pub?output=csv";

// Global data store
let rawData = [];
let chartInstances = {};

// Colors for charts
const colors = {
    blue: 'rgba(59, 130, 246, 0.8)',
    green: 'rgba(16, 185, 129, 0.8)',
    purple: 'rgba(139, 92, 246, 0.8)',
    orange: 'rgba(245, 158, 11, 0.8)',
    red: 'rgba(239, 68, 68, 0.8)',
    borderBlue: 'rgb(59, 130, 246)',
    borderGreen: 'rgb(16, 185, 129)',
    borderPurple: 'rgb(139, 92, 246)'
};

document.addEventListener("DOMContentLoaded", () => {
    fetchData();
    
    const triggerUpdate = () => {
        const school = document.getElementById('schoolFilter').value;
        const start = document.getElementById('startDate').value;
        const end = document.getElementById('endDate').value;
        updateDashboard(school, start, end);
    };

    document.getElementById('schoolFilter').addEventListener('change', triggerUpdate);
    document.getElementById('startDate').addEventListener('change', triggerUpdate);
    document.getElementById('endDate').addEventListener('change', triggerUpdate);
    
    document.getElementById('downloadPdfBtn').addEventListener('click', downloadPDF);
});

function fetchData() {
    Papa.parse(CSV_URL, {
        download: true,
        header: true,
        dynamicTyping: true,
        complete: function(results) {
            // Process raw data to add calculated fields
            rawData = results.data.filter(row => row['Timestamp']).map(row => {
                // Parse dates properly
                const expected = row['Total Number of Students in Class (Expected)'] || 0;
                const present = row['Number of Students Present Today'] || 0;
                const activitiesStarted = row['Total Number of Activities Started by Students'] || 0;
                const activitiesCompleted = row['Total Number of Activities Completed by Students'] || 0;
                
                row.attendance_rate = expected > 0 ? (present / expected) : 0;
                row.completion_rate = activitiesStarted > 0 ? (activitiesCompleted / activitiesStarted) : 0;
                
                // Set default status if missing
                row.Status = row.Status || (row['Was the issue resolved during the session?'] === 'Yes' || row['Was the issue resolved during the session?'] === 'fully resolved' ? 'Closed' : (row['Did you face any technical issues today?'] === 'Yes' ? 'Open' : 'Closed'));
                return row;
            });
            
            // Populate school dropdown
            populateSchoolFilter();
            
            // Set date picker bounds
            const dates = rawData.map(row => row['Date of Lab Session']).filter(Boolean).sort();
            if (dates.length > 0) {
                document.getElementById('startDate').value = dates[0];
                document.getElementById('endDate').value = dates[dates.length - 1];
            }

            // Initial render
            updateDashboard("All", document.getElementById('startDate').value, document.getElementById('endDate').value);
            
            // Update timestamp
            document.getElementById('lastUpdated').innerText = `Last Updated: ${new Date().toLocaleTimeString()}`;
        },
        error: function(err) {
            console.error("Error fetching CSV:", err);
            document.getElementById('lastUpdated').innerText = "Error loading data.";
        }
    });
}

function populateSchoolFilter() {
    const schools = [...new Set(rawData.map(row => row['Select Your School']))].filter(Boolean);
    const filter = document.getElementById('schoolFilter');
    schools.forEach(school => {
        const option = document.createElement('option');
        option.value = school;
        option.textContent = school;
        filter.appendChild(option);
    });
}

function updateDashboard(selectedSchool, startDate, endDate) {
    let filteredData = rawData.filter(row => {
        const dateStr = row['Date of Lab Session'];
        const schoolMatch = selectedSchool === "All" || row['Select Your School'] === selectedSchool;
        const startMatch = !startDate || dateStr >= startDate;
        const endMatch = !endDate || dateStr <= endDate;
        return schoolMatch && startMatch && endMatch;
    });
    
    updateKPIs(filteredData);
    renderAttendanceChart(filteredData);
    renderEngagementChart(filteredData);
    renderCompletionChart(filteredData);
    renderIssuesPieChart(filteredData);
    renderDailySessionsChart(filteredData);
    renderStudentsAffectedChart(filteredData);
    renderDataTable(filteredData);
}

function updateKPIs(data) {
    if (data.length === 0) return;
    
    // KPI 1: Total Sessions
    const totalSessions = data.reduce((sum, row) => sum + (row['How many lab sessions were conducted today?'] || 0), 0);
    document.getElementById('kpi-sessions').innerText = totalSessions;
    
    // KPI 2: Avg Attendance
    const avgAttendance = data.reduce((sum, row) => sum + row.attendance_rate, 0) / data.length;
    document.getElementById('kpi-attendance').innerText = (avgAttendance * 100).toFixed(1) + '%';
    
    // KPI 3: Avg Completion
    const avgCompletion = data.reduce((sum, row) => sum + row.completion_rate, 0) / data.length;
    document.getElementById('kpi-completion').innerText = (avgCompletion * 100).toFixed(1) + '%';
    
    // KPI 4: Total Students
    const totalStudents = data.reduce((sum, row) => sum + (row['Number of Students Present Today'] || 0), 0);
    document.getElementById('kpi-students').innerText = totalStudents;
    
    // KPI 5: Avg Engagement
    const avgEngagement = data.reduce((sum, row) => sum + (row['How engaged were students today?'] || 0), 0) / data.length;
    document.getElementById('kpi-engagement').innerText = avgEngagement.toFixed(1);
    
    // KPI 6: Open Issues
    const openIssues = data.filter(row => row.Status === 'Open' || row.Status === 'In Progress').length;
    document.getElementById('kpi-issues').innerText = openIssues;
}

// Chart utility to destroy previous instance
function createChart(canvasId, config) {
    if (chartInstances[canvasId]) {
        chartInstances[canvasId].destroy();
    }
    const ctx = document.getElementById(canvasId).getContext('2d');
    
    // Global defaults for dark mode
    Chart.defaults.color = '#94a3b8';
    Chart.defaults.borderColor = 'rgba(255,255,255,0.05)';
    
    chartInstances[canvasId] = new Chart(ctx, config);
}

function renderAttendanceChart(data) {
    // Group by school
    const schoolMap = {};
    data.forEach(row => {
        const s = row['Select Your School'];
        if (!schoolMap[s]) schoolMap[s] = { sum: 0, count: 0 };
        schoolMap[s].sum += row.attendance_rate;
        schoolMap[s].count++;
    });
    
    const labels = Object.keys(schoolMap);
    const chartData = labels.map(l => (schoolMap[l].sum / schoolMap[l].count) * 100);
    
    createChart('attendanceChart', {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Avg Attendance %',
                data: chartData,
                backgroundColor: colors.blue,
                borderRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { title: { display: true, text: 'Attendance Rate by School', color: '#f8fafc' } }
        }
    });
}

function renderEngagementChart(data) {
    // Sort by date and group
    const dateMap = {};
    data.forEach(row => {
        const d = row['Date of Lab Session'];
        if (!dateMap[d]) dateMap[d] = { sum: 0, count: 0 };
        dateMap[d].sum += (row['How engaged were students today?'] || 0);
        dateMap[d].count++;
    });
    
    const sortedDates = Object.keys(dateMap).sort();
    const chartData = sortedDates.map(d => dateMap[d].sum / dateMap[d].count);
    
    createChart('engagementChart', {
        type: 'line',
        data: {
            labels: sortedDates,
            datasets: [{
                label: 'Avg Engagement Score',
                data: chartData,
                borderColor: colors.borderPurple,
                backgroundColor: colors.purple,
                tension: 0.3,
                fill: true,
                pointBackgroundColor: '#fff'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { title: { display: true, text: 'Engagement Score Trend', color: '#f8fafc' } },
            scales: { y: { min: 1, max: 5 } }
        }
    });
}

function renderCompletionChart(data) {
    const schoolMap = {};
    data.forEach(row => {
        const s = row['Select Your School'];
        if (!schoolMap[s]) schoolMap[s] = { sum: 0, count: 0 };
        schoolMap[s].sum += row.completion_rate;
        schoolMap[s].count++;
    });
    
    const labels = Object.keys(schoolMap);
    const chartData = labels.map(l => (schoolMap[l].sum / schoolMap[l].count) * 100);
    
    createChart('completionChart', {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Avg Completion Rate %',
                data: chartData,
                backgroundColor: colors.green,
                borderRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { title: { display: true, text: 'Activity Completion Rate by School', color: '#f8fafc' } }
        }
    });
}

function renderIssuesPieChart(data) {
    const issuesMap = {};
    data.forEach(row => {
        if (row['Did you face any technical issues today?'] === 'Yes') {
            const issues = (row['Select all that apply'] || 'Other').split(',');
            issues.forEach(issue => {
                const i = issue.trim();
                issuesMap[i] = (issuesMap[i] || 0) + 1;
            });
        }
    });
    
    const labels = Object.keys(issuesMap);
    const chartData = Object.values(issuesMap);
    
    createChart('issuesPieChart', {
        type: 'doughnut',
        data: {
            labels: labels,
            datasets: [{
                data: chartData,
                backgroundColor: [colors.red, colors.orange, colors.blue, colors.purple, colors.green],
                borderWidth: 0
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { 
                title: { display: true, text: 'Technical Issues Distribution', color: '#f8fafc' },
                legend: { position: 'bottom' }
            }
        }
    });
}

function renderDailySessionsChart(data) {
    const dateMap = {};
    data.forEach(row => {
        const d = row['Date of Lab Session'];
        if (!dateMap[d]) dateMap[d] = 0;
        dateMap[d] += (row['How many lab sessions were conducted today?'] || 0);
    });
    
    const sortedDates = Object.keys(dateMap).sort();
    const chartData = sortedDates.map(d => dateMap[d]);
    
    createChart('dailySessionsChart', {
        type: 'bar',
        data: {
            labels: sortedDates,
            datasets: [{
                label: 'Total Sessions',
                data: chartData,
                backgroundColor: 'rgba(56, 189, 248, 0.6)',
                borderRadius: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { title: { display: true, text: 'Daily Lab Sessions Over Time', color: '#f8fafc' } }
        }
    });
}

function renderStudentsAffectedChart(data) {
    const dateMap = {};
    data.forEach(row => {
        if (row['Did you face any technical issues today?'] === 'Yes') {
            const d = row['Date of Lab Session'];
            if (!dateMap[d]) dateMap[d] = 0;
            dateMap[d] += (row['How many students were affected by this issue?'] || 0);
        }
    });
    
    const sortedDates = Object.keys(dateMap).sort();
    const chartData = sortedDates.map(d => dateMap[d]);
    
    createChart('studentsAffectedChart', {
        type: 'bar',
        data: {
            labels: sortedDates,
            datasets: [{
                label: 'Students Affected',
                data: chartData,
                backgroundColor: colors.red,
                borderRadius: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { title: { display: true, text: 'Students Affected by Technical Issues', color: '#f8fafc' } }
        }
    });
}

function renderDataTable(data) {
    const tbody = document.querySelector('#dataTable tbody');
    tbody.innerHTML = '';
    
    // Sort by timestamp desc and take top 10
    const sorted = [...data].sort((a, b) => new Date(b.Timestamp) - new Date(a.Timestamp)).slice(0, 10);
    
    sorted.forEach(row => {
        const tr = document.createElement('tr');
        
        // Date
        const tdDate = document.createElement('td');
        tdDate.textContent = row['Date of Lab Session'];
        tr.appendChild(tdDate);
        
        // School
        const tdSchool = document.createElement('td');
        tdSchool.textContent = row['Select Your School'];
        tr.appendChild(tdSchool);
        
        // Class
        const tdClass = document.createElement('td');
        tdClass.textContent = row['Class/Grade'];
        tr.appendChild(tdClass);
        
        // Attendance
        const tdAtt = document.createElement('td');
        const attPct = row.attendance_rate;
        tdAtt.textContent = (attPct * 100).toFixed(0) + '%';
        if (attPct < 0.6) tdAtt.className = 'bg-red';
        else if (attPct < 0.8) tdAtt.className = 'bg-yellow';
        else tdAtt.className = 'bg-green';
        tr.appendChild(tdAtt);
        
        // Completion
        const tdComp = document.createElement('td');
        const compPct = row.completion_rate;
        tdComp.textContent = (compPct * 100).toFixed(0) + '%';
        if (compPct < 0.5) tdComp.className = 'bg-red';
        else if (compPct < 0.75) tdComp.className = 'bg-orange';
        else tdComp.className = 'bg-green';
        tr.appendChild(tdComp);
        
        // Engagement
        const tdEng = document.createElement('td');
        const eng = row['How engaged were students today?'] || 0;
        tdEng.textContent = eng;
        if (eng <= 2) tdEng.className = 'text-red';
        else if (eng === 3) tdEng.className = 'text-orange';
        else tdEng.className = 'text-green';
        tr.appendChild(tdEng);
        
        // Issues
        const tdIssues = document.createElement('td');
        tdIssues.textContent = row['Did you face any technical issues today?'];
        tr.appendChild(tdIssues);
        
        // Status
        const tdStatus = document.createElement('td');
        const status = row.Status;
        tdStatus.textContent = status;
        if (status === 'Open') tdStatus.className = 'bg-red';
        else if (status === 'In Progress') tdStatus.className = 'bg-yellow';
        else tdStatus.className = 'bg-green';
        tr.appendChild(tdStatus);
        
        tbody.appendChild(tr);
    });
}

function downloadPDF() {
    const element = document.querySelector('.dashboard-main');
    const opt = {
        margin:       10,
        filename:     'Lab_Performance_Report.pdf',
        image:        { type: 'jpeg', quality: 0.98 },
        html2canvas:  { scale: 2, useCORS: true },
        jsPDF:        { unit: 'mm', format: 'a3', orientation: 'landscape' }
    };
    
    // Add a loading state to button
    const btn = document.getElementById('downloadPdfBtn');
    const originalText = btn.innerHTML;
    btn.innerHTML = "Generating PDF...";
    btn.disabled = true;

    html2pdf().set(opt).from(element).save().then(() => {
        btn.innerHTML = originalText;
        btn.disabled = false;
    });
}
