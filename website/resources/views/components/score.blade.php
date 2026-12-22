@props(['n'])
@php $of = App\Support\Local::digits($n); @endphp
<span class="stars" role="img" aria-label="{{ __(':n out of 5', ['n' => $of]) }}">{{ str_repeat('★', (int) round($n)) }}<s>{{ str_repeat('★', 5 - (int) round($n)) }}</s></span>
