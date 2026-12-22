{{-- $visitors: date => count --}}
@php
    use App\Support\Local;
    $most = max(1, $visitors->max());
    $every = (int) ceil($visitors->count() / 7);
@endphp
<div class="bars" style="--n:{{ $visitors->count() }}" role="img" aria-label="{{ trans_choice('At most :visitors person in a day. The visitors page has a table of every day.|At most :visitors people in a day. The visitors page has a table of every day.', $visitors->max(), ['visitors' => Local::digits($visitors->max())]) }}">
    @foreach ($visitors as $day => $n)
        @php $d = Carbon\Carbon::parse($day); @endphp
        <div data-tip="{{ __(':d: :n people', ['d' => Local::shortDate($d), 'n' => Local::digits($n)]) }}"><i style="height:{{ round($n / $most * 100, 1) }}%"></i>@if (($visitors->count() - 1 - $loop->index) % $every === 0)<span>{{ match (true) { $loop->last => __('Today'), $every === 1 => [__('Sun'), __('Mon'), __('Tue'), __('Wed'), __('Thu'), __('Fri'), __('Sat')][$d->dayOfWeek], default => Local::digits($d->day.'/'.$d->month) } }}</span>@endif</div>
    @endforeach
</div>
