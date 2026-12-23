@php $hour = now()->hour; $name = $me->called(); @endphp
<small>{{ App\Support\Learn::day(today()) }}, {{ App\Support\Local::shortDate(today()) }}</small>
<h1>{{ match (true) { $hour >= 5 && $hour < 12 => __('Good morning, :name', ['name' => $name]), $hour >= 12 && $hour < 17 => __('Good afternoon, :name', ['name' => $name]), default => __('Good evening, :name', ['name' => $name]) } }}</h1>
