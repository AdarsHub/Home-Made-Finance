import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { activeLoanSamples, LoanSummary } from '../../active-loan-data';

interface ChartPoint {
  label: string;
  principal: number;
  interest: number;
}

@Component({
  imports: [CommonModule, FormsModule, RouterLink],
  selector: 'app-dashboard',
  styleUrl: './dashboard.scss',
  templateUrl: './dashboard.html',
})
export class Dashboard {
  readonly yearlyChart: ChartPoint[] = [
    { label: 'Jan', principal: 38, interest: 23 },
    { label: 'Feb', principal: 52, interest: 29 },
    { label: 'Mar', principal: 44, interest: 27 },
    { label: 'Apr', principal: 62, interest: 35 },
    { label: 'May', principal: 57, interest: 32 },
    { label: 'Jun', principal: 72, interest: 43 },
    { label: 'Jul', principal: 64, interest: 39 },
    { label: 'Aug', principal: 78, interest: 48 },
    { label: 'Sep', principal: 70, interest: 45 },
    { label: 'Oct', principal: 88, interest: 57 },
    { label: 'Nov', principal: 80, interest: 53 },
    { label: 'Dec', principal: 96, interest: 64 },
  ];

  readonly monthlyChart: ChartPoint[] = [
    { label: 'W1', principal: 42, interest: 26 },
    { label: 'W2', principal: 67, interest: 39 },
    { label: 'W3', principal: 54, interest: 34 },
    { label: 'W4', principal: 88, interest: 57 },
  ];

  readonly activeLoans: LoanSummary[] = activeLoanSamples;

  chartPeriod: 'month' | 'year' = 'year';
  calculatorPrincipal = 50000;
  calculatorRate = 2;
  calculatorMonths = 5;

  get chartPoints(): ChartPoint[] {
    return this.chartPeriod === 'year' ? this.yearlyChart : this.monthlyChart;
  }

  get estimatedInterest(): number {
    const principal = Math.max(0, Number(this.calculatorPrincipal) || 0);
    const rate = Math.max(0, Number(this.calculatorRate) || 0);
    const months = Math.max(0, Number(this.calculatorMonths) || 0);
    return principal * (rate / 100) * months;
  }

  exportLoans(): void {
    const header = ['Borrower', 'Purpose', 'Principal', 'Monthly rate', 'Next due', 'Status'];
    const rows = this.activeLoans.map((loan) => [
      loan.borrower,
      loan.purpose,
      loan.principal,
      `${loan.rate}%`,
      loan.nextDue,
      loan.status,
    ]);
    const csv = [header, ...rows]
      .map((row) => row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(','))
      .join('\r\n');
    const fileUrl = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const downloadLink = document.createElement('a');

    downloadLink.href = fileUrl;
    downloadLink.download = 'interestflow-loans-demo.csv';
    downloadLink.click();
    URL.revokeObjectURL(fileUrl);
  }
}
