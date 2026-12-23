<div class="signs">@foreach (array_filter($options['signs'] ?? []) as $sign)<span>{{ App\Support\Results::sign($sign) }}</span>@endforeach</div>
