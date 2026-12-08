import { HttpClient } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  imports: [RouterOutlet],
  selector: 'app-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App {
  protected readonly title = signal('frontend');
  constructor(private httpClient: HttpClient) {

  }
  ngOnInit() {
    setTimeout(() => { 
    this.httpClient.get('http://localhost:3000/api/status').subscribe((response: any) => {
      console.log(response.message, 'from frontend');
    })
    ,1000})
  }
}
