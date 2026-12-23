{{-- The marks of a batch, in as many landscape pages as its rows ($pages) and subjects ($groups) need. --}}
@php
    use App\Support\{Gradebook, Local, Results};
    $n = fn ($x) => Local::digits($x); $grades = $options['grade'] && $rules->on; $parts = $options['parts'] ? $result->parts : [];
    $short = ['task' => __('As'), 'quiz' => __('Qz'), 'mid' => __('Md'), 'practice' => __('Pr')]; $wide = count($parts) + 1 + (int) $grades;
    $most = $result->subjects->mapWithKeys(fn ($s) => [$s->id => Results::most($result->rows->pluck("marks.$s->id")->filter())]);
    $totals = $result->subjects->mapWithKeys(fn ($s) => [$s->id => $result->rows->map(fn ($r) => $r->marks[$s->id]['total'] ?? null)->filter(fn ($x) => $x !== null)]);
    $passed = $result->rows->whereStrict('passed', true)->count(); $failed = $result->rows->whereStrict('passed', false)->count(); $page = 0;
@endphp
@foreach ($pages as $rows)@foreach ($groups as $group)
@php $end = $loop->last; $page++; @endphp
<article @class(['paper land', 'parts' => $parts]) lang="{{ app()->getLocale() }}">
    @include('staff.lms.paper-top', ['title' => __('Tabulation sheet'), 'under' => $batch->label().', '.__('In-course marks')])
    <table>
        <thead>
            <tr><th rowspan="2">{{ __('Roll') }}</th><th rowspan="2" class="l">{{ __('Name') }}</th>@foreach ($group as $s)<th colspan="{{ $wide }}">{{ $s->t('name') }}</th>@endforeach
                @if ($end)<th rowspan="2">{{ __('Total') }}@unless ($rules->optional)<small>{{ $n(100 * $result->subjects->count()) }}</small>@endunless</th><th rowspan="2">{{ __('Average') }}</th>@if ($grades)<th rowspan="2">{{ __('Grade') }}</th>@endif @if ($options['place'])<th rowspan="2">{{ __('Merit place') }}</th>@endif @if ($rules->on)<th rowspan="2">{{ __('Result') }}</th>@endif @endif</tr>
            <tr>@foreach ($group as $s)@foreach ($parts as $part)<th>{{ $short[$part] }}@if ($most[$s->id])<small>{{ $n($most[$s->id][$part] ?? '–') }}</small>@endif</th>@endforeach<th>{{ __('Total') }}@if ($parts)<small>{{ $n(100) }}</small>@endif</th>@if ($grades)<th>{{ __('Grade') }}</th>@endif @endforeach</tr>
        </thead>
        <tbody>@foreach ($rows as $row)<tr><td>{{ $n($row->student->code) }}</td><td class="l">{{ $row->student->name }}</td>
            @foreach ($group as $s)
                @php $mark = $row->marks[$s->id] ?? null; $bad = $mark && $rules->on && $mark['total'] < $rules->pass; @endphp
                @foreach ($parts as $part)<td>{{ Gradebook::show($mark['parts'][$part] ?? null) }}</td>@endforeach<td @class(['fail' => $bad])><b>{{ Gradebook::show($mark['total'] ?? null) }}</b></td>@if ($grades)<td @class(['fail' => $bad])>{{ $mark ? Results::grade($mark['total']) : '–' }}</td>@endif
            @endforeach
            @if ($end)<td><b>{{ Gradebook::show($row->sum) }}</b></td><td>{{ Gradebook::show($row->average) }}</td>@if ($grades)<td @class(['fail' => $row->passed === false])>{{ $row->grade ?? '–' }}</td>@endif @if ($options['place'])<td>{{ $n($row->place ?? '–') }}</td>@endif @if ($rules->on)<td @class(['fail' => $row->passed === false])>{{ $row->passed === null ? '–' : ($row->passed ? __('Passed') : __('Not passed')) }}</td>@endif @endif</tr>@endforeach</tbody>
        @if ($loop->parent->last)<tfoot>@foreach ([[__('Class average'), fn ($t) => $t->avg()], [__('Highest'), fn ($t) => $t->max()]] as [$label, $of])<tr><td colspan="2" class="l">{{ $label }}</td>@foreach ($group as $s)<td colspan="{{ $wide }}">{{ Gradebook::show($of($totals[$s->id])) }}</td>@endforeach @if ($end)<td colspan="{{ 2 + (int) $grades + (int) $options['place'] + (int) $rules->on }}"></td>@endif</tr>@endforeach</tfoot>@endif
    </table>
    @include('staff.lms.paper-signs')
    <p class="base small"><span>@if ($rules->on){{ __('Passed') }}: {{ $n($passed) }}, {{ __('Not passed') }}: {{ $n($failed) }}@endif</span><span>{{ Local::date(today()) }}. {{ __('Page :n of :all', ['n' => $n($page), 'all' => $n($pages->count() * $groups->count())]) }}</span></p>
</article>
@endforeach @endforeach
