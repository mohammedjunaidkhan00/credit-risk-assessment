from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
import joblib
from pydantic import BaseModel, Field, computed_field, model_validator
from typing import Literal
import pandas as pd
from contextlib import asynccontextmanager


ml_model = {}
@asynccontextmanager
async def lifespan(app:FastAPI):
    ml_model["model"] = joblib.load("model/calibrated_model.pkl")
    ml_model["threshold"] = joblib.load("model/new_best_threshold.pkl")
    yield
    ml_model.clear()

app = FastAPI(lifespan=lifespan)  

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve static frontend files
app.mount("/static", StaticFiles(directory="static"), name="static")


class LoanApplication(BaseModel):
    person_age                : int = Field(..., description="Applicant age in years. Must be between 18 and 100.", example=35, ge=18, le=100)
    person_income             : int = Field(..., description="Annual income of the applicant in USD.", example=65000, gt=0)
    person_home_ownership     : Literal["OWN", "MORTGAGE", "RENT", "OTHER"] = Field(..., description="Current home ownership status.", examples=['OWN'])
    person_emp_length         : float = Field(..., description="Years of employment experience.", example=5.5, ge=0)
    loan_intent               : Literal['EDUCATION', 'MEDICAL', 'VENTURE', 'PERSONAL', 'HOMEIMPROVEMENT', 'DEBTCONSOLIDATION'] = Field(..., description="Purpose of the loan.", examples=["MEDICAL"])
    loan_grade                : Literal["A", "B", "C", "D", "E", "F", "G"] = Field(..., description="Loan risk grade assigned by lender.")
    loan_amnt                 : int = Field( ..., description="Requested loan amount.", example=15000, gt=0)
    loan_int_rate             : float = Field(..., description="Annual interest rate (%) charged on the loan.", example=11.25, gt=0)
    loan_percent_income       : float = Field(..., description="Loan amount divided by annual income.", example=0.23, ge=0)
    cb_person_default_on_file : Literal["Y", "N"] = Field(..., description="Whether the applicant has a history of default. Y = Yes, N = No.")
    cb_person_cred_hist_length: int = Field(..., description="Credit history length in years.", example=8, ge=0)


    @model_validator(mode="after")
    def check_emp_length(self):
        if self.person_emp_length > self.person_age:
            raise ValueError("person_emp_length cannot be greater than person_age")
        return self


    @computed_field
    @property
    def age_group(self) -> str:
        if self.person_age <= 23:
            return "Early Earners"
        elif self.person_age <= 50:
            return "Prime Working"
        elif self.person_age <= 60:
            return "Pre-Retirement"
        else:
            return "Retirement / Senior Citizens"

@app.get("/")
def greet():
    return {"message": f"HelloWorld"}

@app.post("/predict")
def predict(data: LoanApplication):
    row_data =  pd.DataFrame([data.model_dump()])
    prob =      float(ml_model["model"].predict_proba(row_data)[:, 1][0])
    threshold = float(ml_model["threshold"] - 0.2564)
    pred =      int(prob >= threshold)

    return {
        "Probability": round(prob, 4),
        "Prediction": pred,
        "Threshold": round(threshold, 4),
        "Result": "High Risk (Default)" if pred ==1 else "Low Risk (Repay)",
    }