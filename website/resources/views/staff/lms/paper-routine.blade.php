{{-- The week's classes: a row for each time, a column for each day. $hide: what the heading says already. --}}
@php use App\Models\Learn\ClassTime; use App\Support\{Learn, Local}; @endphp
<article class="paper land rout" lang="{{ app()->getLocale() }}">
    @include('staff.lms.paper-top', ['title' => __('Class routine')])
    <table><thead><tr><th>{{ __('Time') }}</th>@foreach ($days as $d)<th>{{ Learn::day($d) }}</th>@endforeach</tr></thead>
        <tbody>@foreach ($times as $rows)<tr><th>{{ ClassTime::time($rows->first()->starts_at) }}<small>{{ ClassTime::time($rows->first()->ends_at) }}</small></th>
            @foreach ($days as $d)<td>@foreach ($rows->where('weekday', $d) as $c)<div><b>{{ $c->subject->t('name') }}</b>@if ($hide !== 'batch')<span>{{ $c->batch?->label() ?? $c->subject->batches->map->label()->join(', ') }}</span>@endif @if ($hide !== 'teacher')<span>{{ $c->takenBy() }}</span>@endif @if ($hide !== 'room')<span>{{ $c->place() }}</span>@endif</div>@endforeach</td>@endforeach</tr>@endforeach</tbody></table>
    @include('staff.lms.paper-signs')
    <p class="base small"><span></span><span>{{ Local::date(today()) }}</span></p>
</article>
