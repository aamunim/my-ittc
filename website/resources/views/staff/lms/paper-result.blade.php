{{-- A page for each trainee of $result, in the language of the paper. --}}
@php
    use App\Support\{Gradebook, Local, Results};
    $n = fn ($x) => Local::digits($x); $names = Gradebook::names(); $grades = $options['grade'] && $rules->on; $wide = count($result->parts) + 1 + (int) $grades;
@endphp
@foreach ($result->rows as $row)
@php $most = Results::most($row->marks); $lines = $rules->optional ? $result->subjects->filter(fn ($s) => isset($row->marks[$s->id])) : $result->subjects; @endphp
<article class="paper port" lang="{{ app()->getLocale() }}">
    @include('staff.lms.paper-top', ['title' => __('Result sheet'), 'under' => __('In-course marks')])
    <dl class="about"><dt>{{ __('Name') }}</dt><dd>{{ $row->student->name }}</dd><dt>{{ __('Batch') }}</dt><dd>{{ $batch->label() }}</dd><dt>{{ __('Roll') }}</dt><dd>{{ $n($row->student->code) }}</dd><dt>{{ __('Printed on') }}</dt><dd>{{ Local::date(today()) }}</dd></dl>
    <table>
        <thead><tr><th class="l">{{ __('Subject') }}</th>@foreach ($result->parts as $part)<th>{{ $names[$part] }}@if ($most)<small>{{ $n($most[$part] ?? '–') }}</small>@endif</th>@endforeach<th>{{ __('Total') }}<small>{{ $n(100) }}</small></th>@if ($grades)<th>{{ __('Grade') }}</th>@endif</tr></thead>
        <tbody>
        @foreach ($lines as $subject)
            @php $mark = $row->marks[$subject->id] ?? null; $bad = $mark && $rules->on && $mark['total'] < $rules->pass; @endphp
            <tr><td class="l">{{ $subject->t('name') }}</td>
            @if ($mark)@foreach ($result->parts as $part)<td>{{ Gradebook::show($mark['parts'][$part] ?? null) }}@if (! $most && isset($mark['split'][$part])) / {{ $n($mark['split'][$part]) }}@endif</td>@endforeach<td @class(['fail' => $bad])><b>{{ Gradebook::show($mark['total']) }}</b></td>@if ($grades)<td @class(['fail' => $bad])>{{ Results::grade($mark['total']) }}</td>@endif
            @else<td colspan="{{ $wide }}" class="yet">{{ __('No result yet') }}</td>@endif</tr>
        @endforeach
        @if ($options['waiting'])@foreach ($result->waiting as $subject)<tr><td class="l">{{ $subject->t('name') }}</td><td colspan="{{ $wide }}" class="yet">{{ __('Not published yet') }}</td></tr>@endforeach @endif
        </tbody>
    </table>
    <div class="sums"><div><span>{{ __('Average') }}</span><b>{{ Gradebook::show($row->average) }}</b></div>@if ($grades)<div><span>{{ __('Grade') }}</span><b>{{ $row->grade ?? '–' }}</b></div>@endif @if ($options['attendance'])<div><span>{{ __('Attendance') }}</span><b>{{ isset($came[$row->student->id]) ? $n($came[$row->student->id]->percent).'%' : '–' }}</b></div>@endif @if ($rules->on)<div><span>{{ __('Result') }}</span><b @class(['fail' => $row->passed === false])>{{ $row->passed === null ? '–' : ($row->passed ? __('Passed') : __('Not passed')) }}</b></div>@endif</div>
    @if ($rules->on)<p class="small">@if ($grades){{ __('Grades') }}: {{ collect($rules->marks)->map(fn ($mark, $grade) => $grade.' '.$n($mark))->join(', ') }}, F &lt; {{ $n($rules->pass) }}. @endif{{ __('Pass mark: :n', ['n' => $n($rules->pass)]) }}</p>@endif
    @include('staff.lms.paper-signs')
    <p class="base small"><span>{{ __('This sheet shows the in-course marks published by the college.') }}</span></p>
</article>
@endforeach
