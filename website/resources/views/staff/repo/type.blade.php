{{-- What a file is, as a small sheet. --}}
@php $type = $ext ? App\Models\Learn\Material::kindOf($ext) : 'link'; @endphp
<span class="rtype t-{{ $type }}" aria-hidden="true">{{ App\Models\Learn\Material::KINDS[$type][0] }}</span>
