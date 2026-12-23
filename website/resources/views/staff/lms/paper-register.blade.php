{{-- The attendance register of a month: $columns, and the rows in $pages. --}}
@php
    use App\Support\{Local, Register};
    $n = fn ($x) => Local::digits($x); $fill = $options['fill'];
    $ends = ['here' => __('Here'), 'late' => __('Late'), 'absent' => __('Abs.')] + ($leave ? ['leave' => __('Leave')] : []) + ['percent' => __('Rate')];
    // The days share what the roll, the name and the sums leave of the page.
    $wide = min(44, intdiv(1043 - 84 - 160 - 42 * count($ends), max(1, $columns->count())));
@endphp
@foreach ($pages as $rows)
<article class="paper land regi" lang="{{ app()->getLocale() }}">
    @include('staff.lms.paper-top', ['title' => __('Attendance register'), 'under' => $batch->label().', '.$subject->t('name').', '.Register::month($month)])
    <table>
        <colgroup><col style="width:84px"><col>@foreach ($columns as $c)<col style="width:{{ $wide }}px">@endforeach @foreach ($ends as $end)<col style="width:42px">@endforeach</colgroup>
        <thead><tr><th>{{ __('Roll') }}</th><th class="l">{{ __('Name') }}</th>@foreach ($columns as $c)<th @class(['shut' => $c->off])>{{ $n($c->day->day) }}<small>{{ Register::weekday($c->day) }}</small></th>@endforeach @foreach ($ends as $end)<th>{{ $end }}</th>@endforeach</tr></thead>
        <tbody>@foreach ($rows as $row)<tr><td>{{ $n($row->student->code) }}</td><td class="l">{{ $row->student->name }}</td>
            @foreach ($columns as $i => $c)@if ($c->off)@if ($loop->parent->first)<td class="shut" rowspan="{{ $rows->count() }}">@if ($rows->count() > 7)<span>{{ Str::limit($c->off, $rows->count() * 2) }}</span>@endif</td>@endif @else<td @class(['is-'.$row->was[$i] => $row->was[$i]])>{{ Register::sign($row->was[$i]) }}</td>@endif @endforeach
            @foreach ($ends as $key => $end)<td>@if ($fill)@if ($key === 'percent')<b>{{ $row->percent === null ? '–' : $n($row->percent).'%' }}</b>@else{{ $n($row->$key) }}@endif @endif</td>@endforeach</tr>@endforeach</tbody>
    </table>
    <p class="small key">✓ {{ __('Here') }}, {{ __('L') }} {{ __('Late') }}, {{ __('A') }} {{ __('Absent') }}, {{ __('Lv') }} {{ __('On leave') }}</p>
    @include('staff.lms.paper-signs')
    <p class="base small"><span>@if ($fill){{ __('Coming late counts as being there. Leave does not count.') }}@endif</span><span>{{ Local::date(today()) }}. {{ __('Page :n of :all', ['n' => $n($loop->iteration), 'all' => $n($pages->count())]) }}</span></p>
</article>
@endforeach
