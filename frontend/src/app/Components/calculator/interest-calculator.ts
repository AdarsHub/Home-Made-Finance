import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { calculateSimpleInterest, getInterestPeriods, InterestFrequency } from '../../interest-calculation';

@Component({
  imports: [CommonModule, FormsModule, RouterLink],
  selector: 'app-interest-calculator',
  styleUrl: './interest-calculator.scss',
  templateUrl: './interest-calculator.html',
})
export class InterestCalculator {
  private readonly today = new Date();
  principal = 50000;
  interestRate = 2;
  rateFrequency: InterestFrequency = 'monthly';
  termMonths = 6;
  startDate = [
    this.today.getFullYear(),
    String(this.today.getMonth() + 1).padStart(2, '0'),
    String(this.today.getDate()).padStart(2, '0'),
  ].join('-');

  get interestPeriods(): number {
    return getInterestPeriods(this.rateFrequency, this.startDate, this.termMonths);
  }

  get estimatedInterest(): number {
    return calculateSimpleInterest(
      this.principal,
      this.interestRate,
      this.rateFrequency,
      this.startDate,
      this.termMonths,
    );
  }

  get totalRepayment(): number {
    return this.principal + this.estimatedInterest;
  }

  get estimatedMonthlyPayment(): number {
    return this.termMonths > 0 ? this.totalRepayment / this.termMonths : 0;
  }

  get periodDescription(): string {
    switch (this.rateFrequency) {
      case 'daily':
        return `${this.interestPeriods} days`;
      case 'weekly':
        return `${this.interestPeriods.toFixed(1)} weeks`;
      case 'monthly':
        return `${this.interestPeriods} months`;
    }
  }
}
