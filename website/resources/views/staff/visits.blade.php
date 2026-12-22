@extends('staff.layout')
@section('title', 'ভিজিটর')
@php use App\Support\Local; $all = $visitors->sum(); $most = $pages->max(2) ?: 1; @endphp
@section('content')
    <h1>ভিজিটর</h1>
    <p class="lead">কোনো cookie বসে না, কারও পরিচয়ও রাখা হয় না। একজন একই দিনে যতবারই আসুন, একবার গোনা হয়। সার্চ ইঞ্জিনের রোবট বাদ।</p>
    <nav class="tabs" aria-label="কত দিনের">@foreach ([7, 30, 90] as $d)<a href="{{ route('staff.visits', ['days' => $d]) }}" @if ($days === $d) aria-current="true" @endif>{{ Local::digits($d) }} দিন</a>@endforeach</nav>
    <section class="box visits">
        <p class="figure"><b>{{ Local::digits(number_format($all)) }}</b> জন, গত {{ Local::digits($days) }} দিনের প্রতিদিনের যোগফল @include('staff.change')</p>
        @include('staff.bars')
        <details><summary>প্রতিদিনের সংখ্যা</summary><table><thead><tr><th>দিন</th><th>জন</th></tr></thead><tbody>@foreach ($visitors->reverse() as $day => $n)<tr><td>{{ Local::date(Carbon\Carbon::parse($day)) }}</td><td>{{ Local::digits($n) }}</td></tr>@endforeach</tbody></table></details>
    </section>
    <h2 class="gap">যে পাতাগুলো বেশি দেখা হয়</h2>
    @if ($pages->isEmpty())
        <p>এখনো কোনো হিসাব নেই। এই ব্যবস্থা চালুর পর থেকে গোনা শুরু হয়েছে।</p>
    @else
        <ol class="most box">@foreach ($pages as [$name, $url, $n])<li><a href="{{ $url }}" target="_blank" rel="noopener">{{ $name }}</a><b>{{ Local::digits(number_format($n)) }} বার</b><i style="width:{{ round($n / $most * 100, 1) }}%"></i></li>@endforeach</ol>
    @endif
@endsection
