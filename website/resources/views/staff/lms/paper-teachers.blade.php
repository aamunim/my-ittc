{{-- What each teacher did in a month. --}}
@php use App\Support\{Local, Register}; $n = fn ($x) => $x === null ? '–' : Local::digits($x); @endphp
@foreach ($rows->chunk(16) as $part)
<article class="paper land" lang="{{ app()->getLocale() }}">
    @include('staff.lms.paper-top', ['title' => __("Teachers' work"), 'under' => Register::month($month)])
    <table><thead><tr><th class="l">{{ __('Teacher') }}</th>@foreach ($columns as $head)<th>{{ $head }}</th>@endforeach</tr></thead>
        <tbody>@foreach ($part as $t)<tr><td class="l">{{ $t->t('name') }}</td>@foreach ($columns as $key => $head)<td @class(['fail' => $key === 'called' && $t->called < $t->held])>{{ $n($t->$key) }}</td>@endforeach</tr>@endforeach</tbody></table>
    @include('staff.lms.paper-signs')
    <p class="base small"><span>{{ __('Classes are counted by the routine as it is now, without the cancelled ones. Days and hours are averages.') }}</span><span>{{ Local::date(today()) }}. {{ __('Page :n of :all', ['n' => $n($loop->iteration), 'all' => $n($loop->count)]) }}</span></p>
</article>
@endforeach
