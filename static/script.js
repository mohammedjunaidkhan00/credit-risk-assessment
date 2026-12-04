const API_URL = "https://creditriskassessapi.onrender.com/predict";
// const API_URL = "http://127.0.0.1:8000/predict";

const form = document.getElementById("loanForm");
const predictBtn = document.getElementById("predictBtn");
const errorBox = document.getElementById("errorBox");
const resultBox = document.getElementById("resultBox");

const incomeInput = document.getElementById("person_income");
const loanAmntInput = document.getElementById("loan_amnt");
const percentIncomeInput = document.getElementById("loan_percent_income");

// Auto-calculate loan_percent_income when income or loan amount changes
function updateLoanPercentIncome() {
    const income = parseFloat(incomeInput.value);
    const loan = parseFloat(loanAmntInput.value);
    if (income > 0 && loan > 0) {
        percentIncomeInput.value = (loan / income).toFixed(2);
    }
}

incomeInput.addEventListener("input", updateLoanPercentIncome);
loanAmntInput.addEventListener("input", updateLoanPercentIncome);

// Quick Test Presets
const PRESETS = {
    lowRisk: {
        person_age: 35,
        person_income: 85000,
        person_home_ownership: "MORTGAGE",
        person_emp_length: 8.0,
        loan_intent: "HOMEIMPROVEMENT",
        loan_grade: "A",
        loan_amnt: 10000,
        loan_int_rate: 7.5,
        loan_percent_income: 0.12,
        cb_person_default_on_file: "N",
        cb_person_cred_hist_length: 10
    },
    highRisk: {
        person_age: 22,
        person_income: 24000,
        person_home_ownership: "RENT",
        person_emp_length: 0.5,
        loan_intent: "DEBTCONSOLIDATION",
        loan_grade: "E",
        loan_amnt: 12000,
        loan_int_rate: 17.9,
        loan_percent_income: 0.50,
        cb_person_default_on_file: "Y",
        cb_person_cred_hist_length: 2
    }
};

document.querySelectorAll(".preset-btn").forEach(btn => {
    btn.addEventListener("click", () => {
        const data = PRESETS[btn.getAttribute("data-preset")];
        if (!data) return;

        Object.keys(data).forEach(key => {
            if (form.elements[key]) {
                form.elements[key].value = data[key];
            }
        });

        errorBox.style.display = "none";
        resultBox.style.display = "none";
    });
});

// Submit Handler
form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorBox.style.display = "none";
    resultBox.style.display = "none";

    const formData = new FormData(form);
    const age = parseInt(formData.get("person_age"), 10);
    const empLength = parseFloat(formData.get("person_emp_length"));

    // Frontend check matching Pydantic @model_validator
    if (empLength > age) {
        errorBox.innerHTML = `<i class="fa-solid fa-circle-exclamation"></i> <strong>Validation Error:</strong> Employment experience (${empLength} yrs) cannot exceed applicant age (${age} yrs).`;
        errorBox.style.display = "block";
        return;
    }

    const payload = {
        person_age: age,
        person_income: parseInt(formData.get("person_income"), 10),
        person_home_ownership: formData.get("person_home_ownership"),
        person_emp_length: empLength,
        loan_intent: formData.get("loan_intent"),
        loan_grade: formData.get("loan_grade"),
        loan_amnt: parseInt(formData.get("loan_amnt"), 10),
        loan_int_rate: parseFloat(formData.get("loan_int_rate")),
        loan_percent_income: parseFloat(formData.get("loan_percent_income")),
        cb_person_default_on_file: formData.get("cb_person_default_on_file"),
        cb_person_cred_hist_length: parseInt(formData.get("cb_person_cred_hist_length"), 10)
    };

    predictBtn.disabled = true;
    predictBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Evaluating Risk...';

    try {
        const response = await fetch(API_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });

        const rawText = await response.text();
        let result;
        try {
            result = rawText ? JSON.parse(rawText) : {};
        } catch {
            throw new Error(`Server Error (${response.status}): ${rawText || "Empty response from server"}`);
        }

        if (!response.ok) {
            const msg = result.detail
                ? (Array.isArray(result.detail) ? result.detail.map(d => `${d.loc.slice(-1)}: ${d.msg}`).join(", ") : result.detail)
                : `Server Error (${response.status})`;
            throw new Error(msg);
        }

        displayResult(result);

    } catch (err) {
        errorBox.innerHTML = `<i class="fa-solid fa-circle-exclamation"></i> <strong>Error:</strong> ${err.message}`;
        errorBox.style.display = "block";
    } finally {
        predictBtn.disabled = false;
        predictBtn.innerHTML = '<i class="fa-solid fa-calculator"></i> Assess Credit Risk';
    }
});

function displayResult(data) {
    const isHighRisk = data.Prediction === 1;
    const probPct = (data.Probability * 100).toFixed(2);
    const threshPct = Math.max(0, Math.min(100, data.Threshold * 100)).toFixed(2);

    const banner = document.getElementById("verdictBanner");
    banner.className = `verdict-banner ${isHighRisk ? "high-risk" : "low-risk"}`;

    document.getElementById("verdictIcon").innerHTML = isHighRisk
        ? '<i class="fa-solid fa-triangle-exclamation"></i>'
        : '<i class="fa-solid fa-circle-check"></i>';

    document.getElementById("resultTitle").textContent = data.Result;
    document.getElementById("probValue").textContent = `${probPct}%`;
    document.getElementById("thresholdValue").textContent = `${threshPct}%`;
    document.getElementById("predFlag").textContent = `${data.Prediction} (${isHighRisk ? "Default" : "Repay"})`;

    document.getElementById("thresholdLabel").textContent = `Threshold (${threshPct}%)`;
    document.getElementById("thresholdMarker").style.left = `${threshPct}%`;

    const gaugeFill = document.getElementById("gaugeFill");
    gaugeFill.style.background = isHighRisk ? "#ef4444" : "#10b981";
    gaugeFill.style.width = "0%";

    resultBox.style.display = "block";
    resultBox.scrollIntoView({ behavior: "smooth", block: "center" });

    requestAnimationFrame(() => {
        gaugeFill.style.width = `${Math.min(100, probPct)}%`;
    });
}

// Reset form & scroll smoothly to top
form.addEventListener("reset", () => {
    errorBox.style.display = "none";
    resultBox.style.display = "none";
    window.scrollTo({ top: 0, behavior: "smooth" });
});