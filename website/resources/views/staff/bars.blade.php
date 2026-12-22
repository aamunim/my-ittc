{{-- $visitors: date => count --}}
@php
    use App\Support\Local;
    $most = max(1, $visitors->max());
    $every = (int) ceil($visitors->count() / 7);
@endphp
<div class="bars" style="--n:{{ $visitors->count() }}" role="img" aria-label="দিনে সবচেয়ে বেশি {{ Local::digits($visitors->max()) }} জন। প্রতিদিনের সংখ্যা ভিজিটর পাতার ছকে আছে।">
    @foreach ($visitors as $day => $n)
        @php $d = Carbon\Carbon::parse($day); @endphp
        <div data-tip="{{ Local::shortDate($d) }}: {{ Local::digits($n) }} জন"><i style="height:{{ round($n / $most * 100, 1) }}%"></i>@if (($visitors->count() - 1 - $loop->index) % $every === 0)<span>{{ match (true) { $loop->last => 'আজ', $every === 1 => ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'][$d->dayOfWeek], default => Local::digits($d->day.'/'.$d->month) } }}</span>@endif</div>
    @endforeach
</div>
