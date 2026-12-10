import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { activeLoanSamples } from '../../active-loan-data';

@Component({
  imports: [CommonModule, RouterLink],
  selector: 'app-reports',
  styleUrl: './reports.scss',
  templateUrl: './reports.html',
})
export class Reports {
  readonly loans = activeLoanSamples;

  get totalPrincipal(): number {
    return this.loans.reduce((total, loan) => total + loan.principal, 0);
  }

  get onTrackCount(): number {
    return this.loans.filter((loan) => loan.status === 'On track').length;
  }

  get dueSoonCount(): number {
    return this.loans.filter((loan) => loan.status === 'Due soon').length;
  }

  get overdueCount(): number {
    return this.loans.filter((loan) => loan.status === 'Overdue').length;
  }

  get averageProgress(): number {
    return this.loans.length
      ? Math.round(this.loans.reduce((total, loan) => total + loan.progress, 0) / this.loans.length)
      : 0;
  }

  get statusBreakdown() {
    return [
      { label: 'On track', count: this.onTrackCount, className: 'on-track' },
      { label: 'Due soon', count: this.dueSoonCount, className: 'due-soon' },
      { label: 'Overdue', count: this.overdueCount, className: 'overdue' },
    ];
  }

  get donutSegments() {
    const total = this.loans.length;
    if (!total) {
      return [];
    }

    let cumulative = 0;
    return this.statusBreakdown
      .filter((item) => item.count > 0)
      .map((item) => {
        const percent = (item.count / total) * 100;
        const segment = {
          className: item.className,
          dashArray: `${percent} ${100 - percent}`,
          dashOffset: -cumulative,
        };
        cumulative += percent;
        return segment;
      });
  }
}
