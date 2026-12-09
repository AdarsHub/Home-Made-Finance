import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Sidebar } from './Components/dashboard/sidebar/sidebar';

@Component({
  imports: [Sidebar, RouterOutlet],
  selector: 'app-shell',
  styleUrl: './app.scss',
  templateUrl: './app-shell.html',
})
export class AppShell {
  readonly currentYear = new Date().getFullYear();
}
