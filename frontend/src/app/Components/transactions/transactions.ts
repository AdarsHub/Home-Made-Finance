import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

type TransactionStatus = 'Completed' | 'Pending';

interface Transaction {
  reference: string;
  borrower: string;
  type: 'Repayment' | 'Loan disbursement';
  date: string;
  amount: number;
  direction: 'Credit' | 'Debit';
  status: TransactionStatus;
}

@Component({
  imports: [CommonModule, FormsModule, RouterLink],
  selector: 'app-transactions',
  styleUrl: './transactions.scss',
  templateUrl: './transactions.html',
})
export class Transactions {
  readonly transactions: Transaction[] = [
    {
      reference: 'TXN-2048',
      borrower: 'Vijay Kumar',
      type: 'Repayment',
      date: '08 Dec 2026',
      amount: 750,
      direction: 'Credit',
      status: 'Completed',
    },
    {
      reference: 'TXN-2047',
      borrower: 'Suresh Gupta',
      type: 'Repayment',
      date: '07 Dec 2026',
      amount: 800,
      direction: 'Credit',
      status: 'Pending',
    },
    {
      reference: 'TXN-2046',
      borrower: 'Neha Sharma',
      type: 'Repayment',
      date: '06 Dec 2026',
      amount: 313,
      direction: 'Credit',
      status: 'Completed',
    },
    {
      reference: 'TXN-2045',
      borrower: 'Vijay Kumar',
      type: 'Loan disbursement',
      date: '01 Dec 2026',
      amount: 50000,
      direction: 'Debit',
      status: 'Completed',
    },
    {
      reference: 'TXN-2044',
      borrower: 'Suresh Gupta',
      type: 'Loan disbursement',
      date: '28 Nov 2026',
      amount: 40000,
      direction: 'Debit',
      status: 'Completed',
    },
  ];

  searchTerm = '';
  statusFilter: 'All statuses' | TransactionStatus = 'All statuses';

  get filteredTransactions(): Transaction[] {
    const search = this.searchTerm.trim().toLowerCase();
    return this.transactions.filter((transaction) => {
      const matchesSearch =
        !search ||
        transaction.borrower.toLowerCase().includes(search) ||
        transaction.type.toLowerCase().includes(search) ||
        transaction.reference.toLowerCase().includes(search);
      const matchesStatus = this.statusFilter === 'All statuses' || transaction.status === this.statusFilter;
      return matchesSearch && matchesStatus;
    });
  }

  get totalCollected(): number {
    return this.transactions
      .filter((transaction) => transaction.direction === 'Credit' && transaction.status === 'Completed')
      .reduce((total, transaction) => total + transaction.amount, 0);
  }

  get totalDisbursed(): number {
    return this.transactions
      .filter((transaction) => transaction.direction === 'Debit' && transaction.status === 'Completed')
      .reduce((total, transaction) => total + transaction.amount, 0);
  }

  get pendingCount(): number {
    return this.transactions.filter((transaction) => transaction.status === 'Pending').length;
  }
}
