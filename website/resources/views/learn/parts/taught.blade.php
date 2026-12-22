{{-- A class that was taught: its plan, and what the observer gave. --}}
@php use App\Models\Learn\Taught; use App\Support\{Learn, Local}; @endphp
@foreach (Taught::plan() as $part => $label)@if (filled($one->$part))<h3>{{ $label }}</h3><div class="prose">{{ Learn::text($one->$part) }}</div>@endif @endforeach
@if ($one->observed_at)
    <section class="sum"><h3>{{ __('Observation') }}</h3><p class="mk">{{ Local::digits($one->score) }}<em> / {{ Local::digits(Taught::most()) }}</em></p>
        <dl>@foreach (Taught::lines() as $i => $line)<div><dt>{{ $line }}</dt><dd>{{ Local::digits($one->points[$i] ?? 0) }} / {{ Local::digits(Taught::MOST) }}</dd></div>@endforeach</dl>
        @if ($one->comment)<div class="prose">{{ Learn::text($one->comment) }}</div>@endif
        <small>{{ collect([$one->teacher?->t('name'), Local::date($one->observed_at)])->filter()->join(', ') }}</small></section>
@endif
